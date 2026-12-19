# baby.maths — working lab demo

A deterministic, inspectable run of the whole Simon Baby Maths lane:
field expression tree → gradient → damped oscillator trajectory →
low-discrepancy coverage → seeded stream → field-fit/1 parameter recovery →
FFT spectrum → descriptive summary → `explain()` narratives → CSV/LaTeX/JSON
evidence → a frozen control signal for Baby Sound / Baby Graphics → the
one-call generator family showcase (LFO / ADSR / ramp / seeded jitter walk /
damped oscillation) → bounded offline spectral analysis of the same window
via `analyzeSpectrum`, cross-checking the FFT carrier claim against the
analytic one.

## Run

```powershell
npm run build
node examples/baby/maths/demo.mjs
node examples/baby/maths/verify.mjs   # re-checks the evidence bundle invariants
```

## What it produces (in this directory)

| File | Contents |
|---|---|
| `lab_evidence.json` | The frozen run record (`baby.maths.lab-evidence.v1`): field value/gradient, oscillator drift + envelope, low-discrepancy stats, fit status/params/condition/cost, spectrum summary, all five `AnalysisReport`s, and the control signal — byte-canonical JSON with an FNV-1a fingerprint of the embedded evidence. |
| `spectrum.csv` | `bin,magnitude,re,im` rows for the 256-point window of the damped trajectory. |
| `reports.tex` | The five narratives plus a summary tabular and the fit's aligned block, ready to `\input` into a LaTeX document. |
| `demo.simon` | A checked Simon-language sample of the rotation-cell control pattern (validated by `tests/baby_maths_contribution.test.ts` via `check()`). |

Since the generator + analysis batches, the same run also emits, inside the
bundle: the **generator family** section (one line per frozen
`control-signal.v1` record) and the **analysis** section
(`baby.maths.spectrum-analysis.v1` over the damped window, with the
three-way carrier agreement: analytic `dampedControl` Hz vs raw FFT bin vs
the analyzer estimate). `verify.mjs` replays the control signal and the
analysis section from the shipped modules — byte-identical, or it fails. |

## The pipeline, honestly numbered

- **Field** `f(x, y) = 0.5·x² + sin(y)` evaluated at `(2, 1)`: value
  `2 + sin 1 ≈ 2.8414709848`, gradient `(2x, cos y) = (2, 0.5403023059)` —
  precision class *approximate* (transcendental partials inherit Math rounding).
- **Oscillator** `ω₀ = 2.5 rad/s, γ = 0.35/s` for 2 s: measured radius drift
  vs the analytic envelope is reported by the engine (this run: rounding
  level, `1.11e-15`).
- **Coverage**: 64 golden-ratio R2 low-discrepancy samples of the field over
  `[0,2]²` with scalar stats — *approximate*.
- **Seeded stream**: 16 Mulberry32 uniforms from seed 42 (bit-reproducible).
- **field-fit/1**: recovers `y = 2x + 1` from nine exact targets. The recovered
  intercept is honestly `0.9999999999999999` — reported as measured, never
  rounded for display; *rounding-level* precision class.
- **Spectrum**: radix-2 FFT of one power-of-two window; dominant non-DC bin
  and mirror bin are named in the report with the Parseval context and the
  leakage caveat.
- **Control signal** (`baby.maths.control-signal.v1`): carrier frequency from
  the dominant bin at the run's sample rate, plus per-step control points
  `{t, x, envelope}` for Baby Sound / Baby Graphics, all *approximate*.
- **Path traces** (`baby.maths.trace.v1` + `path-samples.v1`): a circle of
  radius 0.6 at 1 Hz traced on the lab grid as x/y control channels
  (65 frozen points), with the demo field `0.5*x^2 + sin(y)` evaluated
  along every traced point — values exactly as evaluated, *approximate*.

## Verified invariants (`verify.mjs`)

1. `lab_evidence.json` is byte-for-byte canonical JSON.
2. `fingerprint(evidence)` recomputed from the file equals the stored fingerprint.
3. The fit result keeps its honest status, condition and tolerance class.

Everything is frozen JSON-serialisable plain data; no host authority, no
network, no runtime dependencies. Numbers printed in the narration are the
same objects written to the artifacts.

## Batch 50: biquadControl on the minimal grid — family coverage complete

Test-only pass (no source change): completes the minimal-grid control-filter
coverage with the biquad family, the one family not exercised in batch 49.

`tests/baby_maths_biquad.test.ts` T33, measured from the shipped modules:

- **Wire honesty on 2 points:** `biquadControl` returns exactly 2 finite
  points (`t`/`x`/`envelope`), frozen record **and** frozen control array
  with points **not** frozen (the batch-18 contract, distinct from the other
  four families), preserved kind/precision/rate, generator suffix
  (`lfo + biquad:lowpass2@4Hz Q0.7071067811865476`), non-empty method line,
  identical JSON round trip, envelope preserved point for point.
- **Edge parameters on two points:** `lowpass2` at `63.999 Hz`, `q = 32`
  and `peaking` at `1e-4 Hz`, `q = 32`, `+36 dB` both stay finite with their
  own generator suffixes.
- **Determinism** at the edge; stage refusals still fire `RANGE`
  (cutoff at Nyquist, `q = 33`) and `BAD_INPUT` (`gainDb` on a non-gain
  kind) on the minimal grid.

Evidence (`lab_evidence.json` fingerprint `ce953b7f`, superseding
`9d15b244`): the `controlMinimalGrid` block gains `biquadFinite`,
`biquadGenerator` and `biquadPointNotFrozen`, replayed by two additional
`verify.mjs` gates. Receipt filed in `receipts/batch-50.md`.
`npm test` **641/641 pass**.

## Batch 49: control filters on the minimal 2-point grid

Test-only pass (no source change): pins every control-filter family on the
smallest admissible grid (`steps: 1` → 2 points) with edge parameters.

`tests/baby_maths_filter.test.ts` T36, measured from the shipped modules:

- **All four families stay finite and keep the wire:** one-pole, band-limit,
  asym smoothing and slew limiting each return exactly 2 points with finite
  `t`/`x`/`envelope`, frozen record, preserved kind/precision/rate, a
  generator carrying the stage suffix (`lfo + onePole:lowpass@4Hz`,
  `lfo + bandLimit:0.0001..63.999Hz`, `lfo + asymSmooth:63.999/0.0001Hz`,
  `lfo + slewLimit:1000000000/s`), a non-empty method line, and an
  identical JSON round trip.
- **Per-family freeze contracts hold at the edge:** one-pole/band-limit/
  asym/slew freeze record + points but not the array (batch contract).
- **Extreme parameters on two points:** `1e-6`/`1e9 per second` slew rates
  and `1e-4`/`63.999 Hz` corners stay finite; the huge-rate slew passes the
  second sample through exactly, the tiny-rate one moves at most one
  `maxStep`.
- **Envelope preserved point for point** through every family; determinism
  pinned; stage refusals (`cutoffHz` at Nyquist, negative slew rate) still
  fire `RANGE` on the minimal grid.

Evidence (`lab_evidence.json` fingerprint `9d15b244`, superseding
`b94e1ea4`): `controlMinimalGrid` bundles the finiteness flags, pass-through
equality, envelope flag and all four generator suffixes, with two
`verify.mjs` gates. Receipt filed in `receipts/batch-49.md`.
`npm test` **640/640 pass**.

## Batch 48: control generators at the grid edges

Test-only pass (no source change): pins numerical quality of the
control-signal generators at both grid boundaries.

`tests/baby_maths_control.test.ts` C7, measured from the shipped modules:

- **Minimal grid:** `steps: 1` yields exactly 2 points through `wireOk`
  (frozen record/array/points, strictly increasing `t`, finite `t`/`x`/
  `envelope`, JSON round trip) for LFO, seeded jitter walk and ramp; the
  ramp still lands exactly on `to = 1`.
- **Maximal grid:** `steps = CONTROL_LIMITS.maxSteps` (4095) yields 4096
  finite points for LFO and jitter walk; the seeded walk is byte-identical
  across repeats at both edges (determinism).
- **Extreme-but-finite `dt`:** `dt = 1e-308` records `sampleRateHz` honestly
  at `1e308` with finite points; `dt = 1e-310` refuses `NON_FINITE` before
  any record exists.
- **Extreme carrier:** `freqHz = 1e300` at normalised amplitude stays
  finite.
- **Edge refusals hold:** `steps = maxSteps + 1` → `BAD_COUNT`,
  `dt = 0` → `BAD_DT`.

Evidence (`lab_evidence.json` fingerprint `b94e1ea4`, superseding
`0d99a379`): `controlEdgeGrids` bundles `minPoints 2`, `maxPoints 4096`,
`maxStepsLimit 4095`, `tinyRate 1e308`, `tinyRefusal NON_FINITE`, with two
`verify.mjs` gates. Receipt filed in `receipts/batch-48.md`.
`npm test` **639/639 pass**.

## Batch 47: extreme step responses across the family

Test-only pass (no source change): pins how the step-response family behaves
at its parameter edges — fast sections measure, slow sections refuse
honestly inside the window.

`tests/baby_maths_biquad.test.ts` T32 (biquad) and
`tests/baby_maths_filter.test.ts` T35 (one-pole / asym / slew), all values
measured from the shipped modules:

- **Fast, near-Nyquist sections measure:** `lowpass2` at `63.999 Hz`,
  `q = 32` gives `finalValue` equal to the shipped DC gain within `1e-12`,
  rise in `(0, 2)` samples, settling in `[1, 5]`, overshoot in `[0, 0.01)`
  (measured `1.38e-6`), `monotone = false`; a `-36 dB` lowshelf settles at
  `10^(-36/20)` (equal to shipped `biquadGain(0)`), a `+36 dB` peaking at
  unity DC — both with finite fast metrics; the one-pole and asym fast cases
  rise in `(0, 2)` samples and settle in `[1, 5]`, one-pole monotone.
- **Slow sections refuse honestly:** `1e-4 Hz` cutoffs (biquad and one-pole,
  `1e-4 Hz` attack corner for asym) and a `1e-6 per second` slew all refuse
  `RANGE` — the 512-sample window cannot reach 10% of `finalValue`.
- **Slew at `1e9 per second`:** one-sample ramp — rise exactly `0.8` samples
  (within `1e-12`), `riseTimeSeconds = riseTimeSamples / 128`, settling
  `1`, peak at sample `1` with value `1`, zero overshoot, monotone.
- Window (`maxSamples = 1`) and spec refusals (cutoff at Nyquist, `q = 33`)
  still hold at the extremes; determinism pinned at the extremes.

Evidence (`lab_evidence.json` fingerprint `0d99a379`, superseding
`f19d5dcb`): `extremeStepResponses` bundles the fast rise/overshoot values
and the four `RANGE` refusal codes, with two `verify.mjs` gates. Receipt
filed in `receipts/batch-47.md`. `npm test` **638/638 pass**.

## Batch 46: numerical quality at extreme chain stage parameters

Test-only pass (no source change): pins how the chain helpers behave when
every stage sits at its documented parameter edge — cutoffs `1e-4`/`63.999`
Hz at 128 Hz, `q` `0.01`/`32`, gains `±36 dB`, slew rates `1e-6`/`1e9` per
second, asym corners swapped to the extremes, and the 16-stage cap with
maximum shelf gains.

`tests/baby_maths_chain.test.ts` T18 pins, all measured from the shipped
modules:

- **Sample path:** a 12-stage extreme chain over a bounded sinusoid returns a
  frozen array of 64 finite values, deterministic; alternating `±1.7e308`
  input refuses `RANGE` at sample 1 (the batch-11 per-sample guard fires on
  the chain path before any non-finite escapes).
- **Control path:** extreme stages keep every control x finite and preserve
  the envelope exactly, point for point.
- **Response:** the LTI extreme chain at an interior 8 Hz is finite with
  phase in `(-π, π]` and `groupDelaySeconds = groupDelaySamples / 128`
  exactly; documented vanishing-numerator refusals still fire at DC and
  Nyquist.
- **Step:** the slow extreme chain (`1e-4 Hz` corners) refuses `RANGE`
  honestly — the 512-sample window cannot reach 10% of its DC product —
  while its DC summary stays finite; the near-Nyquist chain measures with
  finite metrics, `finalValue` exactly equal to the shipped DC product,
  rise `< 5` samples, settling in `[1, 10]`, overshoot in `[0, 0.1)`.
- **DC product:** 16 stacked `+36 dB` lowshelves report
  `chainDcGain = 6.310e28`, finite at the stage cap.

Evidence (`lab_evidence.json` fingerprint `f19d5dcb`, superseding
`ee8d5712`): `chainExtremeNumerics` bundles the finiteness flags, the `RANGE`
slow-step refusal, `fastStepFinalEqualsDc`, and the 16-shelf DC gain, with
two `verify.mjs` gates. Receipt filed in `receipts/batch-46.md`.
`npm test` **636/636 pass**.

## Batch 45: band-limit response anchor summary — `BandLimitResponseSummary`, `bandLimitResponseSummary`

Frozen anchor summary of the band-limit cascade response, composing shipped
helpers with **no filtering arithmetic of its own**:
`bandLimitResponseSummary(lowCutoffHz, highCutoffHz, sampleRateHz)` takes
`spanOctaves` from `bandLimitSpanOctaves` (same corner/rate validation),
gains from `bandLimitGain` at DC (exactly `0` — the highpass kills DC), the
geometric centre `sqrt(low*high)` and Nyquist, and the centre
magnitude/phase/group-delay triple from `bandLimitResponse` (which refuses
DC because phase and group delay are undefined there, so DC is reported as
gain only). `centerGain` and `centerMagnitude` come from different shipped
helpers and agree within `1e-12`, not bit-identically. Refusals propagate
unchanged as `RANGE`; the record is frozen; deterministic.

**Honesty note:** the geometric centre is a design parameter (batch 28), not
a claimed peak of the realised cascade response.

Evidence (`lab_evidence.json` fingerprint `ee8d5712`, superseding
`b23aac48`): the batch-28 design (`4..16 Hz` at `128 Hz`) reports
`dcGain 0`, centre `8 Hz` gain `0.728551` (magnitude `0.728551`), Nyquist
gain `0.337116`, centre group delay `1.6189` samples.

Tests `tests/baby_maths_filter.test.ts` T34: frozen record, span/centre hand
oracles, exact `dcGain === 0`, per-field equality with shipped
`bandLimitGain`/`bandLimitResponse`, gain-vs-magnitude agreement within
`1e-12`, `seconds = samples / rate` delay relation, determinism, full
`RANGE` matrix, and a second corner pair summarising to its own anchors.
`mustExport` and Layer C docs extended; demo adds `bandRespSummary` evidence
with two `verify.mjs` gates; receipt filed in `receipts/batch-45.md`.
`npm test` **635/635 pass**.

## Batch 44: control-path run summary — `FilterChainControlSummary`, `filterChainControlSummary`

Frozen control-path shape summary of a chain, a pure field projection of the
shipped `filterChainControl` with **no filtering arithmetic of its own**:
`filterChainControlSummary(signal, stages)` runs the chain on the control
record and reports `{ kind: "filterChainControlSummary", stageCount,
sampleRateHz, pointCount, generator, method }` — the chain-suffixed generator
identity and the full chained method string, without carrying the filtered x
values. All refusals propagate unchanged from `filterChainControl` (signal
shape, stage list, stage parameters); the summary record is frozen and
deterministic.

**Contract nuance pinned by tests:** the control path derives stage rates
from the grid unless a stage states its own (batch-20 contract), so — unlike
the sample path — missing or mismatched stage `sampleRateHz` are **not**
refusals here; the summary reports the grid rate.

Evidence (`lab_evidence.json` fingerprint `b23aac48`, superseding
`4233d8f5`): the §9r chain (`bandLimit 2..24 Hz`, `asymSmooth 2/12 Hz`,
`slewLimit 24/s` on the seeded jitter walk) reports `stageCount 3`,
`pointCount 33` at `128 Hz`, generator
`jitter-walk + bandLimit:2..24Hz + asymSmooth:2/12Hz + slewLimit:24/s`, and
the `filter chain (3 stages in order; …)` method prefix.

Tests `tests/baby_maths_chain.test.ts` T17: every field exactly equals the
shipped run's own shape, frozen record, determinism, refusals (empty stages,
unknown op, cutoff at/above zero/Nyquist through the stage runner, empty
control record `EMPTY`), and the grid-derived-rate contract (missing and
mismatched stage rates accepted, grid rate reported). `mustExport` and
Layer C docs extended; demo adds `chainControlSummary` evidence with two
`verify.mjs` gates; receipt filed in `receipts/batch-44.md`.
`npm test` **634/634 pass**.

## Batch 43: band-limit time-design summary — `BandLimitTimeDesign`, `bandLimitTimeDesign`

Frozen time-design summary for the band-limit cascade (one-pole highpass at
`lowCutoffHz`, then lowpass at `highCutoffHz`), composing shipped helpers with
**no filtering arithmetic of its own**:
`bandLimitTimeDesign(lowCutoffHz, highCutoffHz, sampleRateHz)` takes
`spanOctaves` from `bandLimitSpanOctaves` (which validates both corners in
`(0, Nyquist)`, `low < high`, and a finite positive rate) and one frozen
`OnePoleTimeDesign` per corner from `onePoleTimeDesign`. Returns frozen
`{ kind: "bandLimitTimeDesign", lowCutoffHz, highCutoffHz, spanOctaves,
sampleRateHz, lowCorner, highCorner }`; record and nested corners frozen;
deterministic. Refusals propagate unchanged as `RANGE` from those helpers.

**Honesty note:** the two corners are designed independently — the cascade's
realised crossover is not asserted here (the measured response stays in
`bandLimitResponse`).

Evidence (`lab_evidence.json` fingerprint `4233d8f5`, superseding
`8f2e94f6`): the batch-28 design (`4..16 Hz` at `128 Hz`) reports
`spanOctaves 2`, low corner `tau 39.789 ms` / `rise 87.425 ms`, high corner
`tau 9.947 ms` / `rise 21.856 ms`, with the low corner strictly slower.

Tests `tests/baby_maths_filter.test.ts` T33: frozen record and nested
corners, span equality with shipped `bandLimitSpanOctaves` and hand
`log2(16/4)`, nested equality with `onePoleTimeDesign`, hand `tau`/`rise`/
`settling` closed forms, Nyquist fractions, low-slower-than-high ordering,
determinism, and the full `RANGE` matrix (order, equal, non-positive,
non-finite, Nyquist corners, bad rates). `mustExport` and Layer C docs
extended; demo adds `bandTimeDesign` evidence with two `verify.mjs` gates;
receipt filed in `receipts/batch-43.md`. `npm test` **633/633 pass**.

## Batch 42: uniform stage table — `FilterChainStageDescriptor`, `FilterChainFootprint`, `filterChainFootprint`

Uniform per-stage descriptor table for a chain, composed from the shipped DC
summary validation with **no filtering arithmetic of its own**:
`filterChainFootprint(stages)` validates the stage list and the shared
explicit finite `sampleRateHz` exactly as `filterChainDcSummary` does, then
reports one frozen descriptor per stage — `{ index, op, biquadKind (biquad
stages only), parameters, dcGain }` where `parameters` echoes every numeric
stage field except `sampleRateHz` (echoed, not derived) and each `dcGain`
comes from the shipped `filterChainDcSummary` stage gains.

Returns frozen `{ kind: "filterChainFootprint", stageCount, sampleRateHz,
stages }`; the stage array, every descriptor and every parameters object are
frozen; deterministic. Refusals propagate unchanged from the DC summary
(`EMPTY`, `BAD_COUNT`, `BAD_INPUT`, stage-parameter `RANGE`).

Evidence (`lab_evidence.json` fingerprint `8f2e94f6`, superseding
`0f87ec45`): the batch-24 chain reports three descriptors —
`lowpass{cutoffHz=4} dc 1.000000`, `biquad/lowshelf{cutoffHz=12, q=√½,
gainDb=6} dc 1.995262`, `slewLimit{maxRatePerSecond=16} dc 1.000000` — with
`sampleRateHz` absent from every parameters object.

Tests `tests/baby_maths_chain.test.ts` T16: five-stage mixed chain, op/index
order, parameter echo per stage kind, `biquadKind` only on biquad stages,
per-stage `dcGain` exact equality with `filterChainDcSummary`, frozen
record/array/descriptors/parameters, determinism, refusal matrix.
`mustExport` and Layer C docs extended; demo adds `chainFootprint` evidence
with two `verify.mjs` gates; receipt filed in `receipts/batch-42.md`.
`npm test` **632/632 pass**.

## Batch 41: one-call chain analysis — `FilterChainAnalysis`, `filterChainAnalysis`

Frozen one-call composition of the chain analyses, with **no filtering
arithmetic of its own**:
`filterChainAnalysis(freqsHz, stages, maxSamples = 512)` validates the stage
list through the shipped `filterChainDcSummary`, reports the shipped
`FilterChainCapabilities`, then runs only the analyses that apply —
`filterChainFrequencySummary` when `supportsResponse` (all-LTI) and
`filterChainStepResponse` when `supportsStepResponse` (nonzero DC) — leaving
the other field `null`. Returns frozen `{ kind: "filterChainAnalysis",
stageCount, sampleRateHz, capabilities, dcSummary, frequencySummary,
stepResponse }`; nested records frozen; deterministic.

**Capability-first parameter semantics:** `freqsHz` is validated only when the
frequency summary runs and `maxSamples` only when the step response runs;
parameters for analyses that do not apply are ignored (documented behaviour,
tested). Stage list/rate/stage-parameter refusals always propagate from the
DC summary first; when an analysis runs, its own refusals propagate unchanged.

Evidence (`lab_evidence.json` fingerprint `0f87ec45`, superseding
`2084f264`): the time-varying batch-24 chain reports `frequencySummary null`,
step final `1.995262...` equal to `dcSummary.chainDcGain`; the all-LTI
highpass chain reports 3 frequency points and `stepResponse null` with
`dcGain 0`.

Tests `tests/baby_maths_chain.test.ts` T15: both capability branches (both
run, step-only, frequency-only), frozen nested records, exact equality with
the shipped helpers, capability-first parameter semantics (empty grid/bad
window ignored when skipped, validated when run), stage-list refusals,
determinism. `mustExport` and Layer C docs extended; demo adds
`chainAnalysis` evidence with two `verify.mjs` gates. Receipt filed in
`receipts/batch-41.md` (no issue #4 comment — cadence change).
`npm test` **631/631 pass**.

## Batch 40: biquad extreme Q/cutoff numerics — half-angle numerators, bounded anchors

Numerical-quality pass on the two-pole section at extreme Q and cutoff.

**Source change (`src/baby/maths/biquad.ts`):** `1 - cos w0` and `1 + cos w0`
in the RBJ numerators are now evaluated through half-angle identities
(`2 sin^2(w0/2)` / `2 cos^2(w0/2)`), and `cos w0` itself as
`1 - 2 sin^2(w0/2)`, so the central coefficient stops cancelling to 0 where
`Math.cos(w0)` rounds to 1. The degenerate guard now tests the half-angle
term and its refusal message says so. The shelf coefficient formulas keep
their published RBJ shape (a `d = 1 - cos w0` rewrite measured no anchor
improvement and was reverted). All existing coefficient, response, step and
design tests pass unchanged.

**Measured effect:** at `lowpass2`, cutoff `1e-6 Hz`, `q = sqrt(1/2)`, the
normalised `b0` matches the half-angle closed form
`sin^2(w0/2) / (1 + alpha)` exactly (relative error `0`, pinned `< 1e-9`);
the plain `1 - cos(w0)` path is off by ~1.4% there. Cutoffs below the old
cancellation edge (~`3e-7 Hz` at 128 Hz) are now refused by the z-plane
stability check instead of the degenerate-coefficient guard — still `RANGE`,
still before any coefficient escapes.

**Tests (`tests/baby_maths_biquad.test.ts` T31):** every extreme-grid
coefficient (8 kinds x cutoffs `1e-4`/`0.5`/`63.999` x q `0.01`..`32`) is
finite and every non-refusing probe returns a finite, phase-normalised,
delay-consistent response with refusals limited to documented zero-numerator
`RANGE`; explicit refusal table at `fc = 0.5`, `q = 32` (lowpass2@Nyquist,
highpass2/bandpass@DC, bandpass@Nyquist, notch@fc) with finite anchors for
the rest; shelf/peaking DC and Nyquist anchors within `1e-3` relative
(measured worst on this grid `8.46e-5`, highshelf `-36 dB`, `fc 1e-4`,
`q 0.04`); tiny-cutoff half-angle numerator accuracy; determinism.

Evidence (`lab_evidence.json` fingerprint `2084f264`, superseding
`f4ce79e4`): `biquadExtremeNumerics` bundles `tinyRel = 0`,
`anchorWorstRel = 8.46e-5` with its witness, and the four documented
`RANGE` refusal codes, replayed by two `verify.mjs` gates.
`npm test` **630/630 pass**.

## Batch 39: chain capability descriptor — `FilterChainCapabilities`, `filterChainCapabilities`

Frozen capability descriptor for a chain stage list, composed from the shipped
DC summary validation with no filtering arithmetic of its own:
`filterChainCapabilities(stages)` returns frozen `{ kind:
"filterChainCapabilities", stageCount, sampleRateHz, dcGain, allLti,
supportsResponse, supportsStepResponse }` where `dcGain = chainDcGain`,
`allLti` is true exactly when no stage is `asymSmooth` or `slewLimit`,
`supportsResponse = allLti` (`filterChainResponse`, response points and
frequency summary apply), and `supportsStepResponse = dcGain !== 0`
(`filterChainStepResponse` refuses zero-DC chains `RANGE`).

Refusals propagate unchanged from `filterChainDcSummary` (list/rate/stage
parameters; non-finite gain `RANGE`); deterministic and frozen.

**Honesty note:** `supportsStepResponse` describes applicability only — with
an explicit small `maxSamples` the step helper can still refuse `RANGE` when
the window does not reach 90% or settle.

Evidence (`lab_evidence.json` fingerprint `f4ce79e4`, superseding
`4c332c28`): the batch-24 chain (`lowpass 4 Hz`, `lowshelf 12 Hz q=√½ +6 dB`,
`slewLimit 16/s`, `128 Hz`) reports `stageCount 3`, `dcGain` equal to
`chainDcSummary.chainDcGain` and `chainStepResponse.finalValue`, `allLti
false`, `supportsResponse false`, `supportsStepResponse true`.

Tests `tests/baby_maths_chain.test.ts` T14: all four combinations (all-LTI
nonzero, time-varying nonzero, all-LTI zero-DC, time-varying zero-DC), frozen
record, exact `dcGain` equality with the DC summary, determinism, and the full
refusal matrix (empty/non-array, 17 stages, unknown stage/missing rate,
mismatched rates, cutoff ≥ Nyquist, invalid asymSmooth corner). `mustExport`
and Layer C docs extended; demo adds `chainCapabilities` evidence with two
`verify.mjs` gates. `npm test` **629/629 pass**.

## Batch 38: LTI chain frequency-response summary — `FilterChainFrequencySummary`, `filterChainFrequencySummary`

Frozen frequency-response summary for an all-LTI chain, composing shipped
helpers with no filtering arithmetic of its own:
`filterChainFrequencySummary(freqsHz, stages)` bundles `points =
filterChainResponsePoints(freqsHz, stages)`, `dcSummary =
filterChainDcSummary(stages)` and `nyquistHz = sampleRateHz / 2`. Returns
frozen `{ kind: "filterChainFrequencySummary", stageCount, sampleRateHz,
nyquistHz, dcSummary, points }`; nested summaries/points are frozen and
deterministic.

Every refusal propagates unchanged from the grid helper (empty/non-array
`EMPTY`, >4096 `BAD_COUNT`, time-varying stage `RANGE`, missing/mismatched/
non-finite rate `BAD_INPUT`, invalid frequencies and stage parameter refusals)
and from the DC summary (non-finite gain `RANGE`). The grid helper runs first,
so LTI and rate validation are reported in its terms.

**Honesty note:** the summary reports sampled values and DC gains exactly as
evaluated; group delay is unclamped and may be negative near Nyquist; a
point at 0 Hz matches `dcSummary.chainDcGain` only within floating
rounding (tested to `1e-12`), not bit-identically.

Evidence (`lab_evidence.json` fingerprint `4c332c28`, superseding
`a729d3ad`): the batch-23 LTI chain sampled at `[4, 7.5, 16]` Hz reports
`stageCount 3`, `nyquistHz 64`, finite `dcChainDcGain` and points equal to the
`chainResponseGrid` evidence at every field.

Tests `tests/baby_maths_chain.test.ts` T13: frozen record/nested records,
`kind`, `stageCount`, `sampleRateHz`, `nyquistHz`, exact equality of `points`
with `filterChainResponsePoints` and `dcSummary` with `filterChainDcSummary`,
0 Hz point magnitude matches chain DC gain within `1e-12`, determinism, and
refusal propagation (empty, 4097 points, time-varying, missing rate, negative
frequency, cutoff ≥ Nyquist). `mustExport` and Layer C docs extended; demo adds
`chainFrequencySummary` evidence with two `verify.mjs` gates.
`npm test` **628/628 pass**.

## Batch 37: numerical-quality pass — shared LTI chain validation and Nyquist extremes

Factored the all-LTI chain check out of `filterChainResponse` into one shared
internal `validateLtiChain` (stage list validation, time-varying `RANGE`
refusal, required shared explicit finite `sampleRateHz`) used by both
`filterChainResponse` and `filterChainResponsePoints`, plus internal
`chainResponseAt` for the accumulation. The grid now validates its chain once
per call instead of once per point (so a full 4096-point grid is cheap) and
names `filterChainResponsePoints` in refusal messages; `filterChainResponse`
messages and results are unchanged.

Added `tests/baby_maths_chain.test.ts` T12 pinning numeric extremes:
frequencies `0`, `1e-9`, `Nyquist - 1e-6` and exact `Nyquist` on a one-pole
lowpass plus shelf chain all produce finite positive magnitude, phase in
`(-π, π]`, finite group delay samples/seconds with `seconds = samples / fs`;
the DC anchor equals `10^(6/20)` within `1e-12`; exact Nyquist stays within
`1e-12` magnitude of `Nyquist - 1e-6` with near-zero phase and negative group
delay (unclamped, as documented). A full 4096-point grid over `[0, Nyquist]`
evaluates without refusal, every point finite, and validation errors name the
grid helper.

Evidence (`lab_evidence.json` fingerprint `a729d3ad`, superseding
`6cc478ca`): the batch-23 LTI chain sampled at `[1e-6, 63.999999, 64]` Hz is
bundled as `chainResponseExtremes` with two `verify.mjs` gates replaying and
checking finiteness, phase range, delay consistency and the near-Nyquist
agreement. **Honesty note:** the one-pole highpass response vanishes at exact
0 Hz (stage helper refuses `RANGE`), so the extreme grid starts at `1e-6` and
the exact Nyquist point is finite; the bundled values are reported exactly as
evaluated. `npm test` **627/627 pass**.

## Batch 36: sampled LTI chain frequency-response grid — `FilterChainResponsePoint`, `filterChainResponsePoints`

Frozen frequency-response grid for an all-LTI chain:
`filterChainResponsePoints(freqsHz, stages)` evaluates the shipped
`filterChainResponse` at each declared frequency in order and returns a frozen
array of frozen points `{ freqHz, magnitude, phaseRad, groupDelaySamples,
groupDelaySeconds }` — no filtering arithmetic of its own.

`freqsHz` must be a non-empty array of at most 4096 numbers (empty/non-array
`EMPTY`, more than 4096 `BAD_COUNT`). Invalid frequencies (non-finite or
negative) and every stage/rate/time-varying refusal propagate from
`filterChainResponse` before any point is returned (stage validation precedes
the frequency check for the first point). Deterministic; points preserve
phase in `(-π, π]` and report group delay unclamped (may be negative near
Nyquist for `bandLimit`).

Evidence (`lab_evidence.json` fingerprint `6cc478ca`, superseding
`efc36df3`): the batch-23 LTI chain (`highpass 3 Hz`, `peaking 14 Hz q=2.5
+6 dB`, `lowpass 40 Hz`, `128 Hz`) sampled at `[4, 7.5, 16]` Hz gives three
points whose 7.5 Hz entry matches `filterChainResponse` exactly.

Tests `tests/baby_maths_chain.test.ts` T11: frozen array and points, per-point
exact equality with `filterChainResponse`, phase range and
`groupDelaySeconds = groupDelaySamples / 128`, determinism, and the refusal
matrix (empty/non-array, 4097 points, missing/mismatched rate, time-varying
stage, negative/NaN frequency, vanishing numerator). `mustExport` and
Layer C docs extended; demo adds `chainResponseGrid` evidence with two
`verify.mjs` gates. `npm test` **626/626 pass**.

## Batch 35: chain time-design summary — `FilterChainTimeDesign`, `filterChainTimeDesign`

Frozen one-call time-design summary for a chain, composing shipped helpers
with no new filtering arithmetic:
`filterChainTimeDesign(stages, maxSamples = 512)` bundles `dcSummary =
filterChainDcSummary(stages)` (per-stage and total DC gains), `stepResponse =
filterChainStepResponse(stages, maxSamples)` (unit-step metrics) and
`allLti = true` exactly when no stage is `asymSmooth` or `slewLimit` (so
`filterChainResponse` applies). Returns frozen `{ kind: "filterChainTimeDesign",
stageCount, sampleRateHz, allLti, dcSummary, stepResponse }`; nested
`dcSummary` and `stepResponse` are frozen and deterministic.

Refusals propagate unchanged from the two helpers: chain list/rate/stage
parameter refusals, `maxSamples`/window refusals, and the zero-DC `RANGE`
from `filterChainStepResponse` (use `filterChainDcSummary` alone for a
zero-DC chain).

**Honesty note:** step metrics interpolate linearly between samples and the
record reports the exact evaluated values; `allLti` reflects the declared
stage ops, not measured linearity.

Evidence (`lab_evidence.json` fingerprint `efc36df3`, superseding
`e583ee7a`): the batch-24 chain (`lowpass 4 Hz`, `lowshelf 12 Hz q=√½ +6 dB`,
`slewLimit 16/s`, `128 Hz`) reports `allLti = false`, `dcSummary.chainDcGain =
1.995262... = stepResponse.finalValue`, rise `12.770` samples, settling `21`
samples, overshoot `0`, `monotone = true`.

Tests `tests/baby_maths_chain.test.ts` T10: frozen record and nested records,
exact equality of nested `dcSummary`/`stepResponse` with the shipped helpers
and `chainDcGain === finalValue`, `allLti` true for all-LTI chains and false
for both `slewLimit` and `asymSmooth`, determinism, refusal propagation
(including zero-DC `RANGE` while `filterChainDcSummary` still describes the
zero-DC chain). `mustExport` and Layer C docs extended; demo adds
`chainTimeDesign` evidence and console line with two `verify.mjs` gates.
`npm test` **625/625 pass**.

## Batch 34: chain DC gain summary — `FilterChainStageDcGain`, `FilterChainDcSummary`, `filterChainDcSummary`

Frozen per-stage and total steady-state (DC) gain summary for a chain,
composing shipped DC gain helpers with no new filtering arithmetic:
`filterChainDcSummary(stages)` validates the stage list and one shared explicit
finite `sampleRateHz` exactly as `filterChainStepResponse` does, then reports
each stage as `{ index, op, dcGain }` (shipped `onePoleGain`, `biquadGain`,
`bandLimitGain` at 0 Hz; time-varying `asymSmooth`/`slewLimit` stages are
validated through their shipped runners and report steady-state unit gain 1)
plus `chainDcGain` as the product of the stage gains. Inner helpers were
factored into a shared `stageDcGain` so the summary and the step response use
one identical gain path.

Returns frozen `{ kind: "filterChainDcSummary", stageCount, sampleRateHz,
stageGains, chainDcGain }` with `stageGains` frozen and each entry frozen;
deterministic.

Unlike `filterChainStepResponse`, the DC summary is defined for zero-DC
chains: a stage gain and the product may be 0 (for example a one-pole
highpass), while the step response still refuses such chains `RANGE`. Refusals
follow the chain list contract (`EMPTY` for empty/non-array, `BAD_COUNT` above
`CHAIN_LIMITS.maxStages`, `BAD_INPUT` for unknown/malformed stages, missing or
mismatched rates), stage parameter refusals propagate unchanged, and
non-finite stage/chain gains refuse `RANGE` defensively.

**Honesty note:** biquad DC gains are exact products of the shipped
coefficients rather than symbolic 1, so a peaking/notch stage at 0 Hz can
report `0.9999999999999992`; the record reports exact evaluated values.

Evidence (`lab_evidence.json` fingerprint `e583ee7a`, superseding
`c11000c1`): the batch-24 chain (`lowpass 4 Hz`, `lowshelf 12 Hz q=√½ +6 dB`,
`slewLimit 16/s`, all at `128 Hz`) reports stage DC gains `1.000000`,
`1.995262`, `1.000000` and `chainDcGain = 1.995262...` matching
`filterChainStepResponse.finalValue` exactly.

Tests `tests/baby_maths_chain.test.ts` T9: frozen summary/array/entries,
indexes and ops, hand shelf DC `10^(gainDb/20)`, product equals `chainDcGain`
and equals step `finalValue`, zero-DC chain defined while step still refuses,
determinism, and the full refusal matrix. `mustExport` and Layer C docs
extended; demo adds `chainDcSummary` evidence with two `verify.mjs` gates.
`npm test` **624/624 pass**.

## Batch 33: asymmetric smoothing time-design summary — `AsymSmoothTimeDesign`, `asymSmoothTimeDesign`

Frozen one-call time-design summary for the asymmetric smoother, composing
shipped helpers with no new filtering arithmetic:
`asymSmoothTimeDesign(attackRiseSeconds, releaseRiseSeconds, sampleRateHz,
maxSamples = 512)` calls `asymSmoothRiseDesign` for the corners and alphas,
then `asymSmoothStepResponse` and `asymSmoothFallResponse` on the designed
corners and the same sampling window. It adds only the analytic time
constants `tau = 1 / (2π · fc)` per corner (equivalently
`riseSeconds / ln(9)`), `nyquistHz = sampleRateHz / 2`, and each cutoff's
fraction of Nyquist validated in `(0, 1)`.

Returns frozen `{ kind: "asymSmoothTimeDesign", attackRiseSeconds,
releaseRiseSeconds, attackCutoffHz, releaseCutoffHz, sampleRateHz,
attackAlpha, releaseAlpha, tauAttackSeconds, tauReleaseSeconds, nyquistHz,
attackCutoffFractionOfNyquist, releaseCutoffFractionOfNyquist, upwardStep,
downwardStep }`; nested step records are frozen and deterministic (`deepEqual`
on repeated calls).

Refusals propagate unchanged: bad targets or rate refuse `RANGE` from
`asymSmoothRiseDesign` (including the cutoff-at-or-above-Nyquist and
underflow cases); non-integer `maxSamples` refuses `BAD_INPUT`; out-of-range,
unrisen or unsettled windows refuse `RANGE` from the step helpers.

**Honesty note:** `upwardStep.riseTimeSeconds` and
`downwardStep.fallTimeSeconds` are measured by linear interpolation between
samples and approximate the design targets within interpolation error; the
record reports exact evaluated values. Equal targets collapse to matching
cutoffs, alphas, taus and Nyquist fractions.

Evidence (`lab_evidence.json` fingerprint `c11000c1`, superseding `2a239677`):
targets `20 ms` / `200 ms` at `128 Hz` give `tauAttackSeconds = 0.009102... s`
(`27.32%` of Nyquist), `tauReleaseSeconds = 0.091024... s` (`2.73%` of
Nyquist), measured upward rise `20.2825 ms`, measured downward fall
`199.9880 ms`, `downwardFinalValue = 0`.

Tests `tests/baby_maths_filter.test.ts` T32: frozen record and nested records,
hand cutoffs/alphas/taus/Nyquist fractions, nested step equality with the
shipped helpers, equal-target collapse, determinism, full refusal matrix
(`RANGE`/`BAD_INPUT`, short window, unrepresentable target). `mustExport` and
Layer C docs extended; demo adds `asymTimeDesign` evidence with two
`verify.mjs` gates. `npm test` **623/623 pass**.

## Batch 32: asymmetric smoothing fall response — `AsymSmoothFallResponse`, `asymSmoothFallResponse`

Downward-step characterisation of the asymmetric smoother, closing the
documented gap that `asymSmoothStepResponse`'s upward step exercises only
`attackAlpha`. `asymSmoothFallResponse(spec, maxSamples = 512)` applies the
downward step `[1, 0, 0, ...]` at sample 1 (zero-delay priming holds a
sample-0 step at steady state); because the target falls below the state at
every sample the trace is exactly the decaying one-pole
`y[k] = (1 - releaseAlpha)^k` to final value `0`, so `releaseAlpha` is
exercised and `attackAlpha` is recorded but not exercised.

Metrics reuse the shipped `stepResponseMetrics` on the complement `1 - y`
(which rises from 0 to 1), so `fallTimeSamples`/`fallTimeSeconds` are the
90%-to-10% drop time of `y`, `settlingSamples`/`settlingTimeSeconds` are the
2% band around `0`, and `monotone` is reported. Returns frozen
`{ kind: "asymSmoothFall", attackCutoffHz, releaseCutoffHz, sampleRateHz,
attackAlpha, releaseAlpha, finalValue: 0, fallTimeSamples, fallTimeSeconds,
settlingSamples, settlingTimeSeconds, monotone }`. Both cutoffs are validated
in `(0, Nyquist)` before any sample is drawn.

Refusals mirror `asymSmoothStepResponse`: missing/non-finite explicit
`sampleRateHz`, non-object spec and non-integer `maxSamples` refuse
`BAD_INPUT`; `maxSamples` outside `[2, 4096]`, unrisen/unsettled windows and
invalid cutoffs refuse `RANGE`.

**Honesty note:** the fall time is measured by linear interpolation between
sampled complement values, so it approximates the analytic one-pole
`ln(9) / (2π · releaseCutoffHz)` within interpolation error; the record
reports the exact evaluated values.

Evidence from the demo / evidence bundle (`lab_evidence.json` fingerprint
`2a239677`, superseding `59285cd6`): the batch-29 design (attack `20 ms`,
release `200 ms` target, release cutoff `1.748496 Hz`) at `128 Hz` gives
measured 90%-to-10% fall `199.988 ms` (`25.598` samples), settling `46`
samples (`359.375 ms`), `monotone = true`, `finalValue = 0`.

Tests `tests/baby_maths_filter.test.ts` T31: frozen record, hand closed forms
for both alphas, analytic fall comparison, exact discrete settling count
`ceil(ln(50) / -ln(1 - releaseAlpha))`, swapped-corner asymmetry proof,
upward-vs-downward comparison, and the full `BAD_INPUT`/`RANGE` refusal
matrix. `mustExport`, Layer C docs extended; demo adds `asymFallDesign`
evidence with two `verify.mjs` gates. `npm test` **622/622 pass**.

## Batch 31: slew-limit rise design — `slewLimitRiseTimeSeconds`, `SlewLimitRiseDesign`, `slewLimitRateForRiseTime`

Closed-form rise-time design pair for the slew-rate limiter, with **no new
filtering arithmetic**. A slew-limited linear ramp advances at
`maxStep = maxRatePerSecond / sampleRateHz` per sample, so its 10–90% span is
`0.8` units and its analytic rise is `0.8 / maxRatePerSecond` seconds —
independent of sample rate:

- `slewLimitRiseTimeSeconds(maxRatePerSecond)` returns `0.8 / maxRatePerSecond`.
- `slewLimitRateForRiseTime(riseSeconds, sampleRateHz)` is its inverse:
  `maxRatePerSecond = 0.8 / riseSeconds`, validated through the shipped
  `slewStepFor` per-sample limit. Returns frozen `SlewLimitRiseDesign`
  `{ maxRatePerSecond, sampleRateHz, riseTimeSeconds, maxStep }`, directly
  usable as a `SlewLimitSpec`.

Requires finite positive rate/rise/target and rate, with finite positive
per-sample step; overflow or underflow to 0 refuses `RANGE`, as do
non-positive/non-finite arguments. Values are rate-independent apart from that
representability check.

**Honesty note:** the measured 10–90% rise from `slewLimitStepResponse` uses
linear interpolation between ramp samples and equals the analytic `0.8/rate`
within rounding whenever the window covers 90%; the record reports the exact
evaluated values.

Evidence from the demo / evidence bundle (`lab_evidence.json` fingerprint
`59285cd6`, superseding `540ed6e0`): target `50 ms` at `128 Hz` gives rate
`16/s`, `maxStep = 0.125`, analytic rise `0.05 s`, measured step rise
`0.05 s` (`6.4` samples).

Tests `tests/baby_maths_filter.test.ts` T30: hand closed forms, frozen record,
inverse round-trips across targets, rate-independent values, direct use as a
`SlewLimitSpec` on both the runner and step response, and the full `RANGE`
refusal matrix (including rate overflow and per-sample-step underflow).
`mustExport`, Layer C docs extended; demo adds `slewRiseDesign` evidence with
two `verify.mjs` gates. `npm test` **621/621 pass**.

## Batch 30: biquad time-design summary — `BiquadTimeDesign`, `biquadTimeDesign`

Frozen one-call inspection record for any nonzero-DC-gain biquad section,
composed from shipped helpers with **no new filtering arithmetic**:
`biquadCoefficients(spec, sampleRateHz)`, `biquadGain(0, spec)` and
`biquadStepResponse(spec, maxSamples)`. `biquadTimeDesign(spec, maxSamples = 512)`
returns `{ kind, cutoffHz, q, sampleRateHz, coefficients, dcGain, stepResponse }`
plus `gainDb` when the spec supplies it, all frozen. `dcGain` always equals
`stepResponse.finalValue`; coefficients are the exact normalised RBJ values and
`stepResponse` carries the batch-19 metrics (`finalValue`, rise, settling,
peak, overshoot, monotone).

The record carries the same explicit finite `sampleRateHz` requirement,
`maxSamples` window `[2, 4096]` and refusal family as `biquadStepResponse`:
zero-DC kinds `highpass2`/`bandpass` refuse `RANGE`, as do unsettled/unrisen
windows, out-of-range Q or Nyquist cutoffs; non-object specs, missing/non-finite
rate and non-integer `maxSamples` refuse `BAD_INPUT`.

**Honesty note:** `lowpass2` at Butterworth `q = 1/sqrt2` has a monotone
magnitude response but its unit-step response still overshoots
(`0.045554`, `monotone = false` here) — the bundled record reports that
measured behaviour rather than assuming monotonicity.

Evidence from the demo / evidence bundle (`lab_evidence.json` fingerprint
`540ed6e0`, superseding `e577f866`): `lowpass2`, `8 Hz`, `q = sqrt(1/2)` at
`128 Hz` composes to `dcGain = 1`, coefficients `b0 = b2 = 0.02995458`,
`b1 = 0.05990916`, `a1 = -1.45424359`, `a2 = 0.57406192`, rise
`5.543461` samples, settling `16` samples, overshoot `0.045554`.

Tests `tests/baby_maths_biquad.test.ts` T30: frozen record/coefficients/step
response, coefficients match independent hand RBJ re-derivation, `dcGain`
matches hand steady-state algebra and equals `stepResponse.finalValue`,
replay identity, determinism, optional `gainDb` for peaking/shelf, and the
full `BAD_INPUT`/`RANGE` refusal matrix. `mustExport`, Layer C docs extended;
demo adds `biquadTimeDesign` evidence with two `verify.mjs` gates. `npm test`
**620/620 pass**.

## Batch 29: asymmetric smoothing rise design — `asymSmoothRiseDesign`

Design helper for the asymmetric one-pole smoothing pair from analytic
continuous 10–90% attack-rise and release-fall times, with **no new filtering
arithmetic**: each target maps through the shipped
`onePoleCutoffForRiseTime` inverse to `fc = ln(9) / (2π · seconds)`, and the
two alphas come from the shipped `onePoleAlpha`. For a one-pole recursion the
10–90% fall of a downward step has the same analytic time constant as the
10–90% rise of an upward step, so one formula covers both.

`asymSmoothRiseDesign(attackRiseSeconds, releaseRiseSeconds, sampleRateHz)`
returns a frozen `AsymSmoothRiseDesign`
`{ attackCutoffHz, releaseCutoffHz, sampleRateHz, attackAlpha, releaseAlpha, attackRiseSeconds, releaseRiseSeconds }`.
Its `attackCutoffHz`/`releaseCutoffHz`/`sampleRateHz` fields make the record
directly usable as an `AsymSmoothSpec`. No ordering between attack and release
is imposed; equal targets collapse to matching one-pole cutoffs. Requires finite
positive attack/release targets and rate with both resulting cutoffs
representable below Nyquist and alpha > 0; all refusals propagate `RANGE`.

**Honesty note:** targets are analytic continuous times. Measured step metrics
interpolate linearly between samples and approximate these times within
interpolation error, and `asymSmoothStepResponse`'s upward step exercises only
`attackAlpha` (the release alpha is recorded but not exercised by that step).

Evidence from the demo / evidence bundle (`lab_evidence.json` fingerprint
`e577f866`, superseding `c35b1a27`): attack `20 ms`, release `200 ms` at
`128 Hz` gives attack cutoff `17.484958 Hz` (alpha `0.576114`), release cutoff
`1.748496 Hz` (alpha `0.082249`); measured upward step rise `20.2825 ms`
within interpolation error of the analytic `20 ms`.

Tests `tests/baby_maths_filter.test.ts` T29: frozen record, hand closed forms
for cutoffs and alphas, exact inverse round-trips, equal/swapped target
symmetries, direct use as an `AsymSmoothSpec` and `asymSmoothStepResponse`
spec, and the full `RANGE` refusal matrix. `mustExport`, Layer C docs extended;
demo §9aa adds `asymDesign` evidence with two `verify.mjs` replay/identity
gates. `npm test` **619/619 pass**.

## Batch 28: band-limit octave-span design helpers — `bandLimitSpanOctaves`, `bandLimitCorners`

Adds the geometric octave-span design pair for the band-limit cascade, with
**no new filtering arithmetic** and the same design-helper discipline as the
Q/bandwidth and one-pole time pairs. For corner cutoffs `low < high`:

- `bandLimitSpanOctaves(lowCutoffHz, highCutoffHz, sampleRateHz)` returns
  `log2(highCutoffHz / lowCutoffHz)`.
- `bandLimitCorners(centerHz, spanOctaves, sampleRateHz)` is its inverse:
  `lowCutoffHz = centerHz · 2^(−span/2)`,
  `highCutoffHz = centerHz · 2^(span/2)`, so
  `sqrt(low · high) = centerHz` and `log2(high/low) = spanOctaves` up to
  rounding. Returns frozen `BandLimitCorners`
  `{ centerHz, spanOctaves, lowCutoffHz, highCutoffHz, sampleRateHz }`, which
  carries `lowCutoffHz`/`highCutoffHz`/`sampleRateHz` and can be passed
  directly as a `BandLimitSpec`.

Both helpers validate through the shipped `bandLimitAlphas` corner rules:
each corner in `(0, Nyquist)` with `alpha > 0` and `low < high`; span helpers
also require finite positive `centerHz`, `spanOctaves` (strictly > 0, since a
zero-width band is degenerate), finite positive `sampleRateHz`, and
representable corners. Refusals are all `RANGE`: non-finite or non-positive
arguments, unrepresentable corners (overflow/underflow or `low >= high`),
reversed or equal corners, corners at/above Nyquist, alpha underflow, and
non-finite or zero span. Values are rate-independent apart from that
representability check.

**Honesty note:** the geometric centre of the corner cutoffs is a design
parameter, not a guarantee of the peak frequency or unity-gain centre of the
cascaded one-pole response.

Evidence from the demo / evidence bundle (`lab_evidence.json` fingerprint
`c35b1a27`, superseding `56b35c28`): centre `8 Hz`, span `2 octaves` at
`128 Hz` gives corners `4` and `16 Hz`, `spanBackOctaves = 2`, geometric mean
`8 Hz`.

Tests `tests/baby_maths_filter.test.ts` T28: frozen record at hand corners,
geometric identities `sqrt(low·high) = centre` and `low/centre = centre/high`,
exact inverse round-trips across span/corner combinations, rate-independent
corner values, corners record accepted directly by `bandLimitSamples`, and
the full `RANGE` refusal matrix. `mustExport`, Layer C docs extended; demo
§9z adds `bandDesign` evidence with two `verify.mjs` replay/identity gates.
`npm test` **618/618 pass**.

## Batch 27: one-pole time-design summary — `onePoleTimeDesign`

Bundles the shipped one-pole design quantities for a single cutoff/rate pair
into one frozen, inspectable record for renderers and lab evidence — **no new
filtering arithmetic**. `onePoleTimeDesign(cutoffHz, sampleRateHz)` composes
`onePoleAlpha`, `onePoleRiseTimeSeconds` and `onePoleSettlingTimeSeconds`, and
adds only the continuous time constant `tauSeconds = 1/(2π cutoffHz)` and the
Nyquist position:

```ts
interface OnePoleTimeDesign {
  cutoffHz; sampleRateHz;
  alpha;                    // 1 − exp(−2π fc/fs)
  tauSeconds;               // 1/(2π fc)
  riseTimeSeconds;          // ln(9)/(2π fc), analytic continuous 10–90 %
  settlingTimeSeconds;      // ln(50)/(2π fc), analytic continuous 2 %
  nyquistHz;                // fs/2
  cutoffFractionOfNyquist;  // fc/(fs/2), in (0, 1)
}
```

Every refusal propagates as `RANGE` from the shipped helpers: non-positive or
non-finite rate/cutoff, cutoff at or above Nyquist, alpha underflow; the record
additionally requires `0 < cutoffFractionOfNyquist < 1`. Values are frozen and
deterministic.

Evidence from the demo / evidence bundle (`lab_evidence.json` fingerprint
`56b35c28`, superseding `9706d9a5`): at `4 Hz / 128 Hz`:
`alpha = 0.17827504196612276`, `tauSeconds = 0.039788735772973836`,
`riseTimeSeconds = 0.08742478814151496`,
`settlingTimeSeconds = 0.1556544497007755`, `nyquistHz = 64`,
`cutoffFractionOfNyquist = 0.0625` (6.25 % of Nyquist).

Tests `tests/baby_maths_filter.test.ts` T27: frozen deterministic record equal
field-for-field to the shipped helpers, hand `tau = 1/(2π fc)`, alpha→tau
identity `−1/(fs ln(1 − alpha)) = tau` to `1e-12` relative, `rise = tau ln 9`
and `settling = tau ln 50`, rate doubling changes only rate-dependent fields,
boundary just below Nyquist stays inside `(0, 1)`, and full `RANGE` refusal
matrix. `mustExport`, Layer C docs extended; demo §9y adds `timeDesign`
evidence with two `verify.mjs` replay/identity gates. `npm test` **617/617
pass**.

## Batch 26: one-pole settling-time design helpers — `onePoleSettlingTimeSeconds`, `onePoleCutoffForSettlingTime`

Extends batch 25's closed-form time design to the 2% settling band with **no
new filtering arithmetic**. For the exact sampled one-pole recursion
`y[k] = 1 − (1 − alpha)^k`, `alpha = 1 − exp(−2π fc/fs)`, the continuous
exponential `y(t) = 1 − exp(−t/τ)` (`τ = 1/(2π fc)`) has remaining distance
`1 − y = exp(−t/τ)` falling to 2% at `t = τ ln(50) = ln(50)/(2π fc)`.
`onePoleSettlingTimeSeconds(cutoffHz, sampleRateHz)` returns that analytic
settling time in **seconds**; `onePoleCutoffForSettlingTime(settlingSeconds,
sampleRateHz)` is its inverse `fc = ln(50)/(2π settlingSeconds)`. Values are
rate-independent; the explicit finite rate validates representability through
the shipped `onePoleAlpha` rules (cutoff in `(0, Nyquist)`, alpha `> 0`).
Refusals are all `RANGE`: non-positive/non-finite rate, cutoff or settling
seconds; cutoff at/above Nyquist; alpha underflow; a settling target too fast
for the rate (needs cutoff ≥ Nyquist); a target so slow the cutoff underflows
to 0.

**Honesty note:** unlike rise (linear interpolation between samples),
`stepResponseMetrics` reports `settlingSamples` as the integer sample index
`k` with `(1 − alpha)^k ≤ 0.02`, i.e. the ceiling of the analytic settling
time in samples (except at exact band boundaries). Its `settlingSeconds` is
therefore at least this analytic time and less than one sample longer.

Evidence from the demo / evidence bundle (`lab_evidence.json` fingerprint
`9706d9a5`, superseding `a1916201`): cutoff `4 Hz` at `128 Hz` gives
`settlingTimeSeconds = 0.1556544497007755` (`19.923769561699263` analytic
samples), `cutoffBack = 4` (exact round-trip); `onePoleStepResponse` measures
`settlingSamples = 20`, `settlingSeconds = 0.15625` (`20/128`), within one
sample of analytic.

Tests `tests/baby_maths_filter.test.ts` T26: hand closed-form `ln(50)/(2π fc)`
and invariant `t · fc = ln(50)/(2π)` across cutoffs `0.5, 4, 12, 40 Hz`,
exact inverse round-trip to `1e-12` relative, rate-independence of the
seconds value, measured settling sample equals `ceil(analytic samples)` and
within one sample of analytic, rise/settling constant ratio `ln(50)/ln(9)`,
and the full `RANGE` refusal matrix including the Nyquist settling edge
`ln(50)/(π fs)`. `mustExport`, Layer C docs extended; demo §9x adds
`settleDesign` evidence with two `verify.mjs` replay/identity gates.
`npm test` **616/616 pass**.

## Batch 25: one-pole rise-time design helpers — `onePoleRiseTimeSeconds`, `onePoleCutoffForRiseTime`

Bridges a sound/control target ("I want a 10–90 % smoothing rise of…) to the
shipped one-pole filter family with closed-form inverses and **no new filtering
arithmetic**.

For the exact sampled recursion `y[k] = 1 − (1 − alpha)^k`,
`alpha = 1 − exp(−2π fc/fs)`, the continuous exponential
`y(t) = 1 − exp(−t/τ)` has `τ = 1/(2π fc)`, so its 10–90 % rise is
`ln(9)/(2π fc)`. `onePoleRiseTimeSeconds(cutoffHz, sampleRateHz)` returns that
analytic rise in **seconds**; `onePoleCutoffForRiseTime(riseSeconds,
sampleRateHz)` is its inverse `fc = ln(9)/(2π riseSeconds)`. Both are
rate-independent in value (the rate only validates representability), require
finite `sampleRateHz > 0`, and validate the cutoff through the shipped
`onePoleAlpha` rules: cutoff in `(0, Nyquist)`, alpha `> 0`. Refusals are all
`RANGE` (non-positive/non-finite rate, cutoff or rise; cutoff at/above Nyquist;
alpha underflow to 0; a rise too fast for the rate needing cutoff ≥ Nyquist; a
rise so slow the cutoff underflows to 0).

**Honesty note:** `stepResponseMetrics` finds the 10–90 % crossings by linear
interpolation between samples, so its measured `riseTimeSamples/fs`
*approximates* the analytic continuous rise within interpolation error rather
than equalling it exactly.

Evidence from the demo / evidence bundle (`lab_evidence.json` fingerprint
`a1916201`, superseding `f55da385`): cutoff `4 Hz` at `128 Hz` gives
`alpha = 0.17827504196612276`, `riseTimeSeconds = 0.08742478814151496`
(`11.190372882113914` samples), `cutoffBack = 4` (exact round-trip);
`onePoleStepResponse` measures `stepRiseSamples = 11.185223180575994` with
`stepRiseSeconds = 0.08738455609824995` — a difference of about `0.00515`
samples from the analytic rise, solely from linear interpolation between
samples.

Tests `tests/baby_maths_filter.test.ts` T25: hand closed-form `ln(9)/(2π fc)`
and invariant `rise · fc = ln(9)/(2π)` for cutoffs `0.5, 4, 12, 40 Hz`, exact
inverse round-trip to `1e-12` relative, rate-independence of the seconds
value, step-measured rise within `0.05` samples of analytic, alpha/tau identity,
and the full `RANGE` refusal matrix including the Nyquist rise edge
`ln(9)/(π fs)`. `mustExport`, Layer C docs extended; demo §9w adds
`riseDesign` evidence with two `verify.mjs` replay/identity gates.
`npm test` **615/615 pass**.

## Batch 24: chain unit-step response — `filterChainStepResponse`

Completes the chain characterisation alongside batch 23's all-LTI frequency
response. `filterChainStepResponse(stages, maxSamples = 512)` runs the batch-19
sample-1 unit step (`[0, 1, 1, …]`) through `filterChainSamples` and measures
it with `stepResponseMetrics`, returning a frozen record with `kind:
"filterChain"`, `stageCount`, `sampleRateHz` and the shared metrics.

**`finalValue` is the chain's steady-state DC gain:** the product of each LTI
stage's shipped DC gain — `onePoleGain(0, …)` for one-pole `lowpass`/`highpass`,
`biquadGain(0, …)` for biquad sections (including shelf `A²` at DC), and
`bandLimitGain(0, …)` for band-limit cascades — with time-varying stages
contributing their steady-state unit gain (both `asymSmooth` and `slewLimit`
settle to their input on a constant level). Every stage is validated
(cutoffs, rates, coefficients) **before** the zero-DC check. A chain whose DC
gain is 0 (any chain containing a one-pole highpass, a `highpass2`/`bandpass`
biquad, or a `bandLimit` stage) refuses `RANGE` because its unit-step trace
decays back to zero and relative overshoot/settling are undefined.

**Contract and refusals:** stage list follows the batch-20 chain rules
(non-array/empty → `EMPTY`, over `CHAIN_LIMITS.maxStages` → `BAD_COUNT`,
non-object/unknown op → `BAD_INPUT`). All stages must carry the same explicit
finite `sampleRateHz` (missing, non-finite or mismatched → `BAD_INPUT`), since
the shared metrics need one rate for seconds and settling. `maxSamples` follows
batch 19: integer in `[2, 4096]`, default 512 (non-integer/NaN → `BAD_INPUT`,
out of range → `RANGE`); stage parameter errors, zero-DC refusal and
unrisen/unsettled windows all refuse `RANGE` before any output escapes.

Evidence from the demo / evidence bundle (`lab_evidence.json` fingerprint
`f55da385`, superseding `a071e452`): the three-stage chain
`lowpass 4 Hz → lowshelf 12 Hz Q √½ +6 dB → slewLimit 16/s` at 128 Hz over
256 samples:
`finalValue = 1.99526231496888` (the lowshelf DC gain `A²`),
`riseTimeSamples = 12.769678815800832` (`riseTimeSeconds = 0.099763115748444`),
`settlingSamples = 21` (`settlingSeconds = 0.1640625`),
`overshootFraction = 0`, `monotone = true`. `peakSample = 181` is the first
sample attaining the exact floating maximum `peakValue = 1.9952623149688797`
(one ulp below `finalValue`; the trace's approach then stays inside the
monotone tolerance), and `overshootFraction` is 0 because the peak never
exceeds `|finalValue|`.

Tests `tests/baby_maths_chain.test.ts` T7–T8: hand-composed trace oracle
(`filterChainSamples` + `stepResponseMetrics` with hand DC gain) deep-equal to
the wrapper, time-varying-only chain settling to `finalValue = 1` with zero
overshoot and monotone true, frozen deterministic replay; refusal matrix for
empty/oversized/unknown lists, missing/NaN/mismatched rates, `maxSamples`
1/4097/10.5/NaN, zero-DC chains (one-pole highpass, biquad `highpass2`,
`bandLimit`), stage-validation precedence over zero-DC, invalid slew rate and
an unsettled short window. `mustExport`, Layer C docs extended; demo §9v adds
`chainStepResponse` evidence with two `verify.mjs` replay/identity gates.
`npm test` **614/614 pass**.

## Batch 23: LTI filter-chain frequency response — `filterChainResponse`

Batch 20 shipped chain execution and left one honest limit: no aggregated
frequency response was claimed for a chain containing a time-varying stage
(`asymSmooth`, `slewLimit`). Batch 23 closes the complementary case without
adding any new filtering arithmetic:

`filterChainResponse(freqHz, stages)` returns
`{ magnitude, phaseRad, groupDelaySamples, groupDelaySeconds }` for a chain
whose stages are all LTI — one-pole `lowpass`/`highpass`, `biquad` (all eight
kinds, including shelves with `gainDb`) and `bandLimit` — by calling the
shipped stage response functions and multiplying their magnitudes, summing
their phases (normalised into `(-π, π]`, `-0` → `0`) and summing their group
delays. Near-Nyquist negative group delay from a `bandLimit` stage is
reported as negative, exactly as in batch 15.

**Contract and refusals:** the stage list follows the batch-20 chain rules
(non-array/empty → `EMPTY`, more than `CHAIN_LIMITS.maxStages` → `BAD_COUNT`,
non-object/unknown op → `BAD_INPUT`). Any chain containing `asymSmooth` or
`slewLimit` refuses `RANGE` because no steady-state frequency response exists
for a time-varying stage. Every LTI stage must carry the same explicit finite
`sampleRateHz` (missing, non-finite or mismatched → `BAD_INPUT`), `freqHz`
must be finite and `>= 0` (`RANGE` otherwise), and stage-level refusals
propagate unchanged before aggregation (for example one-pole `highpass` at DC
or `biquad lowpass2` at Nyquist refuse `RANGE` when the numerator vanishes).
The result is frozen.

Evidence from the demo / evidence bundle (`lab_evidence.json` fingerprint
`a071e452`, superseding `43a33bfe`): the three-stage LTI chain
`highpass 3 Hz → biquad peaking 14 Hz Q 2.5 +6 dB → lowpass 40 Hz` at 7.5 Hz,
128 Hz sample rate:
`magnitude = 0.899405532965354`, `phaseRad = 0.5017735755055686`,
`groupDelaySamples = 0.3566161678796342`,
`groupDelaySeconds = 0.002786063811559642`, matching the hand product/sum of
`onePoleResponse`/`biquadResponse`/`onePoleResponse` within `1e-12`.

Tests `tests/baby_maths_chain.test.ts` T5–T6: product/sum agreement with the
shipped stage responses across six frequencies (magnitude within `1e-12`
relative, phase wrapped, group delay within `1e-9` relative, seconds exact),
single-stage equality, `bandLimit` negative delay preserved at Nyquist,
deterministic frozen replay; refusal matrix for time-varying stages,
missing/NaN/mismatched rates, empty/oversized/unknown stage lists, negative
or non-finite `freqHz`, and propagated vanishing-numerator stage refusals.
`mustExport`, Layer C docs and diagnostics extended; demo §9u adds
`chainResponse` evidence with two `verify.mjs` replay/identity gates.
`npm test` **612/612 pass**.

## Batch 22: time-varying step characterisation — `asymSmoothStepResponse`, `slewLimitStepResponse`

Batch 19 characterised the LTI sections on a unit step applied at sample 1
(`[0, 1, 1, …]`), because zero-delay priming holds a sample-0 step at steady
state. The two time-varying stages settle to `finalValue = 1` on an upward
step too, so they get the same treatment through the shipped
`stepResponseMetrics` and stage runners:

- `asymSmoothStepResponse(spec, maxSamples = 512)` feeds the step through
  `asymSmoothSamples` and returns the shared metrics with
  `kind: "asymSmooth"`, `attackCutoffHz`, `releaseCutoffHz`, `sampleRateHz`,
  `attackAlpha` and `releaseAlpha`. Because the target stays above the state,
  the trace is exactly a one-pole lowpass with `attackAlpha`:
  `y[k] = 1 − (1 − attackAlpha)^k`; `releaseAlpha` is recorded for
  completeness but never exercised by a step up, so changing only
  `releaseCutoffHz` leaves every metric unchanged. With equal attack and
  release corners the metrics match `onePoleStepResponse` at that cutoff.
  Both cutoffs are still validated in `(0, Nyquist)` before any sample is
  drawn.
- `slewLimitStepResponse(spec, maxSamples = 512)` feeds the step through
  `slewLimitSamples` and returns the shared metrics with `kind: "slewLimit"`,
  `maxRatePerSecond`, `sampleRateHz` and `maxStep = maxRatePerSecond /
  sampleRateHz`. The trace is the exact linear ramp
  `y[k] = min(k · maxStep, 1)`: zero overshoot, always monotone, peak at
  `ceil(1 / maxStep)` samples (or sample 1 when `maxStep ≥ 1`), 10–90% rise
  `0.8 / maxStep` (or `0.8` when `maxStep ≥ 1`, since the first sample lands
  on 1), settling at `ceil(0.98 / maxStep)`.

**Shared contract and refusals:** `maxSamples` default 512, allowed
`[2, 4096]`; missing/non-finite explicit `sampleRateHz` or non-integer
`maxSamples` refuses `BAD_INPUT`, non-object `spec` `BAD_INPUT`, out-of-range
`maxSamples` or windows too short to reach 90% or settle inside 2% `RANGE`,
and stage parameter errors (cutoffs outside `(0, Nyquist)`, non-positive or
non-finite rate limits) propagate unchanged as `RANGE`. Every refusal happens
before any sample is drawn.

Evidence from the demo / evidence bundle (`lab_evidence.json` fingerprint
`43a33bfe`, superseding `4acb812f`):
- `asymSmoothStepResponse({attackCutoffHz: 4, releaseCutoffHz: 12,
  sampleRateHz: 128}, 256)`: `attackAlpha = 0.17827504196612276`, rise
  `11.185223` samples, settling `20`, monotone `true` — matching the
  closed-form trace `1 − (1 − a)^k` through the hand-computed metrics.
- `slewLimitStepResponse({maxRatePerSecond: 16, sampleRateHz: 128}, 256)`:
  `maxStep = 0.125`, rise `6.4` samples (`0.8 / 0.125`), settling `8`
  (`ceil(0.98 / 0.125)`), peak sample `8`, overshoot `0`, monotone `true`.

Tests `tests/baby_maths_filter.test.ts` T23–T24: hand one-pole trace oracle
and `attackAlpha`/`releaseAlpha` closed forms, release-invariance,
equal-corner agreement with `onePoleStepResponse`, frozen record and
deterministic replay; closed-form slew metrics over six `maxStep` regimes
including the one-sample jump, independent hand ramp trace agreement; full
refusal matrices (missing/NaN rate, non-object spec, `maxSamples`
1/4097/10.5/NaN, invalid attack/release cutoffs, invalid rates, unrisen and
unsettled windows). `mustExport`, Layer C docs and diagnostics extended; demo
§9t adds `timeVaryingSteps` evidence with two `verify.mjs` replay/identity
gates. `npm test` 610/610 pass.

## Batch 21: shelf design helpers — `shelfQForSlope`, `shelfSlopeForQ`

Shelving sections shipped in batch 18 use the RBJ cookbook **Q-variant**
(`alpha = sin(w0)/(2Q)`), while the original cookbook also defines a shelf
**slope** `S` in its S-variant. The two are exactly related at fixed gain and
corner frequency: equating
`alpha_Q = sin(w0)/(2Q)` with
`alpha_S = (sin(w0)/2) * sqrt((A + 1/A) * (1/S - 1) + 2)`, where
`A = 10^(gainDb/40)`, yields the closed form

- `shelfQForSlope(gainDb, slope)` = `1 / sqrt((A + 1/A) * (1/S - 1) + 2)`
- `shelfSlopeForQ(gainDb, q)` = `1 / ((1/q^2 - 2) / (A + 1/A) + 1)`

These are exact inverses to floating-point rounding and add no new filtering
behaviour: passing the returned `q` into `biquadCoefficients` with kind
`lowshelf` or `highshelf` reproduces the cookbook S-variant coefficients
bit-for-bit up to rounding (verified by hand-oracle comparison across both
kinds, gains 6 / 12 / −9 dB, slopes 0.5 / 1 / 2). Slope `S = 1` gives the
Butterworth value `Q = 1/sqrt2` at **every** gain; gain 0 dB gives
`Q = sqrt(S/2)` and `S = 2Q²`. As in batch 18, `S = 1` is a monotone
*magnitude* response; its unit-step response still overshoots slightly
(~3.9% at 12 dB, from batch 19).

**Domain and refusals (all `RANGE`, matching the design-helper family):**
`gainDb` finite within `±36` dB; `slope` finite > 0; `q` finite in `(0, 32]`;
`RANGE` when the shelf radicand `(A + 1/A)(1/S − 1) + 2` is non-positive
(e.g. 12 dB with slope 6), when `q` would underflow to 0 (tiny slope), when
`q` exceeds the cap 32 (e.g. 0 dB slope 4096), or when the inverse slope
underflows to 0 (tiny `q`).

Evidence from the demo / evidence bundle (`lab_evidence.json` fingerprint
`4acb812f`, superseding `31fd2423`):
- 12 dB, slope 1: `q = 0.7071067811865475` (Butterworth), inverse slope
  `shelfSlopeForQ(12, 1/sqrt2) = 1.0000000000000002` (rounding-level);
- 6 dB, slope 2: `q = 1.0315538558199033`; `shelfSlopeForQ(6, 1) =
  1.8924720021370787`.

Tests `tests/baby_maths_biquad.test.ts` T21–T22: hand-oracle radicand
comparison over six gains × six slopes with the admissible/refused split,
slope-1 Butterworth identity at every gain, gain-0 closed forms, hand
S-variant coefficient equivalence for lowshelf and highshelf, bidirectional
round-trip identities, and the full `RANGE` refusal matrix (bad `gainDb`,
zero/negative/non-finite slope or `q`, non-positive radicand, underflow,
cap, boundary ±36 dB admissible). Index docs + diagnostics updated; demo §9s
adds `shelfDesign` evidence with two `verify.mjs` replay/identity gates.
`npm test` 608/608 pass.

## Batch 20: bounded filter-stage chains — `filterChainSamples`, `filterChainControl`

A renderer or controller often needs a short pipeline (band-limit, then
attack/release smooth, then tame slew) rather than one filter call per stage.
`filterChainSamples(samples, stages)` and
`filterChainControl(signal, stages)` apply a declared, bounded list of shipped
filter stages **in order**, forwarding each stage's parameters unchanged to
its own shipped function. The chain adds no arithmetic of its own: every
stage validates and refuses exactly as it does alone, and the first refusal
aborts the whole call before any result is returned.

**Stage union (`FilterChainStage`):**
- `{ op: "lowpass" | "highpass", cutoffHz, sampleRateHz? }` — one-pole
  `filterSamples` / `filterControl`;
- `{ op: "biquad", kind, cutoffHz, q, gainDb?, sampleRateHz? }` — any of the
  eight biquad kinds;
- `{ op: "bandLimit", lowCutoffHz, highCutoffHz, sampleRateHz? }`;
- `{ op: "asymSmooth", attackCutoffHz, releaseCutoffHz, sampleRateHz? }`;
- `{ op: "slewLimit", maxRatePerSecond, sampleRateHz? }`.

**Contract details:**
- Bounded: `CHAIN_LIMITS = { maxStages: 16 }`. Non-array or empty `stages`
  refuses `EMPTY`; more than 16 refuses `BAD_COUNT`; missing/unknown `op` or
  non-object stage refuses `BAD_INPUT`; stage parameter failures propagate
  the stage's own code before any output exists.
- Sample path: every stage must carry an explicit finite `sampleRateHz`
  (missing/non-finite → `BAD_INPUT` from the stage), inputs remain untouched,
  each intermediate and final array is frozen.
- Control path: the source `control-signal.v1` record is never mutated; the
  envelope is copied unfiltered at every stage; rates derive from the grid
  unless a stage states them. Each stage appends its own suffix to
  `generator` in order (e.g. `jitter-walk + bandLimit:2..24Hz +
  asymSmooth:2/12Hz + slewLimit:24/s`), and the returned frozen record's
  `method` becomes `filter chain (N stages in order; final stage equation:
  …)`, preserving the final stage's exact equation while the generator trail
  carries full provenance.
- Honesty: no aggregated frequency response or attenuation is claimed for a
  chain that contains a time-varying stage (`asymSmooth`, `slewLimit`); the
  caller reads the per-stage suffixes and each stage's documented domain.

Evidence from the demo / evidence bundle (`lab_evidence.json` fingerprint
`31fd2423`, superseding `92428514`):
- 3-stage chain `bandLimit 2..24 Hz → asymSmooth 2/12 Hz → slewLimit 24/s`
  at 128 Hz on the step `[0,1,1,1,0,0,-1,-1,-1,0,…]`:
  `0.000, 0.059, 0.124, 0.183, 0.133, 0.019, -0.169, -0.356, -0.544, -0.693,
  -0.629, -0.566, -0.507, -0.454, -0.406, -0.364`; largest consecutive jump
  `0.1875` = exactly `24/128`, the slew ceiling.
- Control chain on `jitterWalk` reproduces the generator trail
  `jitter-walk + bandLimit:2..24Hz + asymSmooth:2/12Hz + slewLimit:24/s`,
  envelope preserved pointwise, method prefix `filter chain (3 stages in
  order; final stage equation: …)`.

Tests `tests/baby_maths_chain.test.ts` (T1–T4): exact byte-level equality
against manual stage-by-stage composition of the shipped functions (including
highpass + shelf, and a one-stage chain equal to the bare stage); order
sensitivity (slew→lowpass differs from lowpass→slew on steps); control wire
contract (grid, envelope, x equality with the sample path within `1e-15`,
frozen record, source untouched, generator suffix order, singular/plural
method grammar); refusal matrix (empty, over ceiling, at ceiling allowed,
unknown op, non-object stage, propagated stage codes, missing sample rate,
empty/oversized streams, non-uniform/empty control record); deterministic
replay. Index exports `chain.ts`, `mustExport` updated, Layer C docs +
diagnostics extended. Demo §9r adds `filterChain` evidence with two
`verify.mjs` replay gates. `npm test` 606/606 pass.

## Batch 19: step-response characterisation — `stepResponseMetrics`, `onePoleStepResponse`, `biquadStepResponse`

Answers "what does this section do to a step?" with a bounded, frozen,
JSON-serialisable metrics record, complementing `biquadGain`/`biquadResponse`
(frequency view) with the time view.

**Convention — the step starts at sample 1.** Zero-delay priming means a
filter fed a constant from sample 0 is already at steady state, so a step
applied at sample 0 would be invisible. Both wrappers therefore synthesise
the unit step as `[0, 1, 1, ...]` of length `maxSamples` (default 512,
allowed `[2, 4096]`), run it through the shipped `filterSamples` /
`biquadSamples`, and characterise the response.

**Metrics (`stepResponseMetrics(response, finalValue, sampleRateHz)`):**
- `riseTimeSamples` / `riseTimeSeconds` — 10% → 90% crossing of
  `finalValue` span, linear interpolation between samples.
- `peakSample` / `peakValue` / `overshootFraction` — earliest extremum in the
  direction of `finalValue`, excess beyond `finalValue` relative to
  `|finalValue|` (0 when never exceeding final).
- `settlingSamples` / `settlingSeconds` — first integer sample index from
  which `|y − finalValue| ≤ 2%·|finalValue|` for the rest of the window.
- `monotone` — every step moves toward `finalValue` within
  `1e-12·|finalValue|`.
- Refusals: `RANGE` when the trace never reaches 90% or is still outside the
  2% band at the last sample (explicit — widen the window); `RANGE` when
  `finalValue` is 0 (no span to measure); `EMPTY`/`NON_FINITE`/`BAD_COUNT`
  mirror stream validation.

**Wrappers:**
- `onePoleStepResponse(spec, maxSamples?)` — lowpass only (`finalValue` = 1,
  records `alpha`). `highpass` refuses `RANGE` because its DC gain is 0 and
  its unit-step response decays back to zero instead of settling to a
  plateau. Missing/non-finite explicit rate → `BAD_INPUT`; non-integer
  `maxSamples` → `BAD_INPUT`, out-of-range → `RANGE`.
- `biquadStepResponse(spec, maxSamples?)` — any nonzero-DC-gain section:
  `lowpass2`, `notch`, `allpass`, `peaking`, `lowshelf`, `highshelf`.
  `finalValue` = `biquadGain(0, spec)` (so `lowshelf` settles to `A²`).
  `highpass2` and `bandpass` refuse `RANGE` (DC gain 0); explicit
  `sampleRateHz` required. Records `kind`, `cutoffHz`, `q`, `sampleRateHz`
  and `gainDb` when present.

**Honest finding from the probe that shaped the tests:** a monotone
magnitude response does not imply a monotone step response. The Butterworth-q
`lowshelf` gain curve falls monotonically from `A²` to 1, yet its unit-step
response overshoots the `A²` plateau by about **3.9%** (peak `4.1377` vs
`3.9811` at 12 dB, 8 Hz, 128 Hz grid, 1024-sample window). Batch 18's
monotonicity claim was about the magnitude curve; batch 19's tests state the
time-domain overshoot explicitly (`overshootFraction` ≈ 0.039, `monotone`
false) and index docs now say "magnitude response is monotone". Resonant
`lowpass2` q=4 overshoots 65.8% and takes 82 samples to settle; `allpass`
q=2 overshoots too; the one-pole lowpass is overshoot-free and settles by the
closed form `floor(ln 0.02 / ln(1 − alpha)) + 1` (= 20 samples at 4 Hz,
128 Hz).

Evidence from the demo / evidence bundle (`lab_evidence.json` fingerprint
`92428514`, superseding `766368c1`, 128 Hz grid):
- one-pole lowpass 4 Hz: `alpha 0.17828`, rise `11.185` samples (87.4 ms),
  settling `20` samples (156 ms), overshoot 0, monotone true.
- lowpass2 q=4 at 8 Hz: rise `3.086` samples, overshoot 65.8%, peak sample 9,
  settles at 82 samples, monotone false.
- lowshelf 12 dB q=1/√2 at 8 Hz: `finalValue 3.9811` (= A²), overshoot 3.9%,
  settles at 19 samples, monotone false.

Tests `T20` (`tests/baby_maths_biquad.test.ts`) and `T21–T22`
(`tests/baby_maths_filter.test.ts`): synthetic-hand trace oracle for all
metrics including mirrored negative `finalValue`; hand recrossing oracle for
one-pole rise and settling; lowpass-biquad peak/overshoot/settling/monotone
cross-check against an independent hand difference equation over all six
nonzero-DC kinds; refusal matrices (rise, settle, zero `finalValue`, bad
window, missing/non-finite rate, highpass/bandpass zero-DC). Index Layer C
docs + diagnostics updated. Demo §9q adds `stepResponse` with two
`verify.mjs` replay gates. `npm test` 602/602 pass.

## Batch 18: shelving biquads — `lowshelf` and `highshelf`

Two new `BiquadKind` members roll off a plateau boost or cut instead of
forming a peak: `lowshelf` (gain on the low side, unity at Nyquist) and
`highshelf` (unity at DC, gain on the high side). Both use the **RBJ
cookbook shelf formulas in their Q-variant** (`alpha = sin(w0)/(2Q)`) with the
existing spec shape `{ kind, cutoffHz, q, gainDb, sampleRateHz? }`:

```
A  = 10^(gainDb/40),  s = 2*sqrt(A)*alpha,  c = cos(w0),  w0 = 2*pi*fc/fs
lowshelf:  b = A*[(A+1)-(A-1)c + s, 2((A-1)-(A+1)c), (A+1)-(A-1)c - s] / a0
           a = [(A+1)+(A-1)c + s, -2((A-1)+(A+1)c), (A+1)+(A-1)c - s] / a0
highshelf: same with c negated (b1/a1 signs flip accordingly)
```

- **Exact anchor gains:** `lowshelf` has DC gain `A^2 = 10^(gainDb/20)`
  (the plateau), Nyquist gain `1`, and gain `A = 10^(gainDb/40)` at `fc`
  (half the plateau in dB). `highshelf` swaps DC and Nyquist. Verified by
  probe and tests to within `1e-12` relative.
- **Shape:** with the Butterworth value `q = 1/sqrt(2)` the shelf transition
  is monotone with **no overshoot** beyond the plateau gain (checked across a
  13-frequency sweep in T18). Larger `q` steepens the transition at the cost
  of resonant overshoot near the corner; the shared `q <= 32` cap and z-plane
  stability check still apply.
- **Shared contract unchanged:** `gainDb` is required (missing/NaN →
  `BAD_INPUT`) and bounded `|gainDb| <= 36` (`RANGE`); other kinds still
  refuse `gainDb`; cutoff in `(0, Nyquist)`, degenerate-cutoff refusal,
  steady-DC priming (a constant stream starts at the exact DC gain from
  sample 0), overflow refusal, and the control-record path (envelope copied
  unfiltered, record + **control array** frozen — note `biquadControl` does
  not freeze the individual points, unlike the one-pole family's
  `filterControl`) all inherit. Generator gains the `dB<gainDb>` tag for
  shelves (`+ biquad:lowshelf@8Hz Q2 dB6`) and `method` names the shelf kind.
- **Honesty:** the bilinear transform prewarps frequency — exact at `fc`,
  approximately analog elsewhere; approximate double arithmetic throughout.

Evidence from the demo / evidence bundle (`lab_evidence.json` fingerprint
`766368c1`, superseding `a76a3cf6`; 128 Hz grid, 12 dB at 8 Hz, q =
`1/sqrt(2)`):
- `lowshelf`: DC `3.9811` (= `10^(12/20)`), fc `1.9953` (= `10^(12/40)`),
  Nyquist `1.0000`.
- `highshelf`: DC `1.0000`, fc `1.9953`, Nyquist `3.9811`.
- Constant stream `[1, 1, 1, 1]` through the lowshelf: first sample `3.9811`
  (steady-DC priming exact within rounding).

Tests T18–T19 (`tests/baby_maths_biquad.test.ts`): independent hand RBJ
shelf coefficient oracle across both kinds × gains `[-9, 0, 6, 12]` × q
`[0.5, 1/sqrt(2), 2]` × cutoffs `[4, 8, 20]`; DC/fc/Nyquist gain checks;
Butterworth monotonicity and bound sweep for both shelves; constant-stream
priming; refusal matrix (missing/NaN/over-cap gainDb, gainDb on lowpass2,
q cap, Nyquist cutoff, q = 0, unknown kind); `±36 dB` boundary stability;
control-record generator/method/envelope/grid/frozen checks and sample-path
equality. Index Layer C docs + diagnostics updated. Demo §9p adds `shelf` to
the evidence bundle with two `verify.mjs` replay gates. `npm test` 599/599
pass.

## Batch 17: slew-rate limiter (`slewLimitSamples`, `slewLimitControl`)

Attack/release smoothing changes how fast a curve approaches its target; the
slew limiter bounds the rate of change itself, in units per second:

- `slewLimitSamples(x, { maxRatePerSecond, sampleRateHz })`
- `slewLimitControl(signal, { maxRatePerSecond, sampleRateHz? })`

with the exact clamp stated in every record:

```
maxStep = maxRatePerSecond / sampleRateHz
y[k] = clamp(x[k], y[k-1] - maxStep, y[k-1] + maxStep)
y[0] = x[0] (state primed from the first sample, zero-delay)
```

- **Contract:** `maxRatePerSecond` must be finite and `> 0` (refuses `RANGE`
  otherwise, and also when `maxRatePerSecond / sampleRateHz` overflows a
  finite double or underflows to `0`). Zero/negative/NaN rate refuses `RANGE`;
  missing or non-finite explicit rate on the samples path refuses `BAD_INPUT`
  like `filterSamples`.
- **Honest properties:** no frequency response is claimed (the clamp is a
  piecewise-linear time-varying map). Because the clamp keeps the state inside
  `[y[k-1] - maxStep, y[k-1] + maxStep]` and never moves past a finite target,
  the output is **always finite for finite inputs** — there is no overflow
  refusal path — and always stays within the input range. Constant streams
  pass unchanged (`x[k] − y[k-1] = 0`), and when the limit exceeds every input
  jump the input passes through **identically**.
- **Control contract:** the x channel is limited; the envelope is copied
  unfiltered; output is a fresh frozen record on the same `t` grid;
  `generator` gains the suffix `+ slewLimit:<rate>/s` and `method` records the
  clamp equation and the calculated `maxStep`.

Evidence from the demo / evidence bundle (`lab_evidence.json` fingerprint
`a76a3cf6`, superseding `95f40074`; 128 Hz grid):

- Step vector `[0, 1, 1, 1, 0, -1]` at 8 units/s (maxStep `0.0625`):
  `0.0000, 0.0625, 0.1250, 0.1875, 0.1250, 0.0625` — exact in binary, every
  jump at most `maxStep`.
- `jitterWalk` limited at 4 units/s: measured max step `0.03125` equals the
  per-sample limit `4/128 = 0.03125`.
- Limit 1000 units/s passes a `[0, 0.25, -0.5, 1]` vector through identically
  (`passThroughWhenLarge: true`).

Tests T19–T20 (`tests/baby_maths_filter.test.ts`): hand clamp oracle, exact
binary step trace `deepEqual`, per-step bound, constant pass-through, input
range containment, identical pass-through when the limit is large, extreme
finite inputs staying finite and bounded, empty input `EMPTY`, refusal matrix
(zero/negative/NaN/infinite limit, zero rate, NaN rate as `BAD_INPUT`,
missing explicit rate, step underflow to 0, step overflow), and the
control-record contract (grid, unfiltered envelope, frozen record/points,
generator/method strings, sample-path equality, explicit rate agreement,
refusal on the control path). Index Layer C docs + diagnostics + contribution
`mustExport` updated. Demo §9o adds `slewLimit` to the evidence bundle with
two `verify.mjs` replay gates. `npm test` 597/597 pass.

## Batch 16: asymmetric one-pole smoothing — attack and release (`asymSmoothSamples`, `asymSmoothControl`)

A symmetric smoother cannot be fast on rises and slow on falls. The asymmetric
one-pole recursion uses two cutoffs:

- `asymSmoothSamples(x, { attackCutoffHz, releaseCutoffHz, sampleRateHz })`
- `asymSmoothControl(signal, { attackCutoffHz, releaseCutoffHz, sampleRateHz? })`

with the exact difference equation stated in every record:

```
y[k] = y[k-1] + alpha * (x[k] - y[k-1]),
alpha = attack alpha when x[k] > y[k-1], else release alpha
alphaAttack = 1 - exp(-2*pi*attackCutoffHz/fs), alphaRelease = 1 - exp(-2*pi*releaseCutoffHz/fs)
y[0] = x[0] (state primed from the first sample, zero-delay)
```

- **Contract:** both corners are validated individually in `(0, Nyquist)` (any
  ordering allowed — `releaseCutoffHz` may be below `attackCutoffHz`). Missing
  or non-finite explicit rate on the samples path refuses `BAD_INPUT` like
  `filterSamples`; overflow of the intermediate difference refuses `RANGE`
  before any non-finite sample escapes.
- **Honest properties:** the recursion is piecewise-linear (time-varying), so
  no LTI frequency response is claimed — there is no gain helper for it. The
  output is a convex combination of the previous state and the current target,
  so it **never overshoots the input range**, stays constant on constant input
  (`y[0] = x[0]` and `x[k] = state` takes the release branch with zero
  difference), and reduces **exactly** to the one-pole lowpass
  `filterSamples` when the two cutoffs are equal.
- **Control contract:** the x channel is smoothed; the envelope is copied
  unfiltered; output is a fresh frozen record on the same `t` grid;
  `generator` gains the suffix `+ asymSmooth:attack/releaseHz` and `method`
  records both alphas and the branch condition.

Evidence from the demo / evidence bundle (`lab_evidence.json` fingerprint
`95f40074`, superseding `fc2fdab1`; 128 Hz grid):

- Step trace on `[0, 0, 1, 1, 1, 1, 0, 0, 0, 0]` with attack 2 Hz / release
  12 Hz: `0.000, 0.000, 0.094, 0.178, 0.255, 0.325, 0.180, 0.100, 0.055, 0.031`.
- First sample of a 0→1 rise is the attack alpha `0.0935`; first sample of a
  1→0 fall is `1 - releaseAlpha = 0.5549` — the rise is markedly slower than
  the fall at these corners.
- Equal corners (`4 Hz` / `4 Hz`) on `jitterWalk` agree with
  `filterControl(lowpass@4)` to a maximum difference of `0`.

Tests T17–T18 (`tests/baby_maths_filter.test.ts`): hand recursion oracle with
the branch condition, first-sample attack/release alpha checks and
rise-slower-than-fall inequality, exact lowpass equality when corners agree,
constant pass-through, boundedness with no overshoot across an alternating
vector, refusal matrix (zero attack corner, release corner at Nyquist, NaN
corner, zero rate as `RANGE`, missing explicit rate as `BAD_INPUT`, overflow),
and the control-record contract (grid, unfiltered envelope, frozen
record/points, generator/method strings, sample-path equality, explicit rate
agreement, refusal on the control path). Index Layer C docs + diagnostics +
contribution `mustExport` updated. Demo §9n adds `asymSmooth` to the evidence
bundle with two `verify.mjs` replay gates. `npm test` 595/595 pass.

## Batch 15: band-limit response summary — `bandLimitGain` and `bandLimitResponse`

`bandLimitGain(freqHz, { lowCutoffHz, highCutoffHz, sampleRateHz })` returns the
steady-state magnitude of the batch-14 cascade: the product of the one-pole
highpass at `lowCutoffHz` and the one-pole lowpass at `highCutoffHz`.
`bandLimitResponse(freqHz, spec)` returns the full response triple — magnitude,
phase in `(-pi, pi]`, and analytic group delay `-d(phase)/dw` in samples and
seconds — reusing the shipped `onePoleResponse` algebra stage by stage.

- **Explicit rate contract:** both response helpers require an explicit finite
  `sampleRateHz` (`BAD_INPUT` when omitted, matching `onePoleGain` /
  `onePoleResponse`); corners and their order are validated exactly as in
  `bandLimitSamples` (`lowCutoffHz < highCutoffHz` inside `(0, Nyquist)`).
- **Composition:** because the cascade transfer function is `H_hp · H_lp`,
  the phase is the wrapped sum of the two stage phases (normalised to
  `(-pi, pi]`, `-0` → `0`) and the group delay is the sum of the stage group
  delays, `0.5 + tauD_hp + tauD_lp`, where
  `tauD = beta (cos w - beta) / |D|^2` and `beta = 1 - alpha`.
- **Refusals:** `bandLimitResponse` refuses `RANGE` where the highpass stage
  vanishes (DC and integer multiples of the sample rate), where phase and
  group delay are undefined; negative or NaN frequency refuses `RANGE`.

Evidence from the demo / evidence bundle (128 Hz grid, `2..12 Hz` cascade,
`lab_evidence.json` fingerprint `fc2fdab1`, superseding `c247e54e`):

- At 6 Hz: response magnitude `0.8104` equals `bandLimitGain` `0.8104` (to
  `1e-12`) and agrees with the measured steady-state gain from batch 14
  (`0.8104`, within 1%); phase `-0.0114 rad` (the highpass lead and lowpass lag
  nearly cancel at this frequency); group delay `1.9339` samples
  (`1.51e-2 s`).
- At Nyquist (`64 Hz`): group delay `-0.3323` samples — the true discrete
  cascade delay turns negative near Nyquist, the sum of the two stage delays
  (documented true property, not clamped).

Tests T15–T16 (`tests/baby_maths_filter.test.ts`): hand stage-product magnitude
formula matched within `1e-12` at seven frequencies plus exact DC zero and
agreement with the product of shipped `onePoleGain` values; hand analytic
phase (`pi/2 - w/2 - argD_hp - argD_lp`) and group delay (`0.5 + tauD_hp +
tauD_lp`) matched within `1e-12`, stage-sum equality with `onePoleResponse`,
phase normalisation range, and the refusal matrix (DC as `RANGE`, equal corners,
Nyquist corner, missing explicit rate as `BAD_INPUT`, negative/NaN frequency).
Index Layer C docs + diagnostics + contribution `mustExport` updated. Demo §9m
adds `bandLimitResponse` to the evidence bundle with two `verify.mjs` replay
gates (response replays from shipped modules; response magnitude matches
`bandLimitGain`, phase range, seconds conversion, and the measured 6 Hz gain
within 1%). `npm test` 593/593 pass.

## Batch 14: band-limit cascade — one-pole highpass then lowpass (`bandLimitSamples`, `bandLimitControl`)

Composing the two shipped one-pole sections removes DC drift and smooths fast
motion in one call. `bandLimitSamples(x, { lowCutoffHz, highCutoffHz,
sampleRateHz })` filters a bounded sample stream, and `bandLimitControl(signal,
{ lowCutoffHz, highCutoffHz })` does the same on the x channel of a
control-signal.v1 record (grid supplies the rate unless `sampleRateHz` is
given explicitly; the envelope is copied unfiltered).

- Order: one-pole **highpass at `lowCutoffHz`** first, then one-pole **lowpass
  at `highCutoffHz`** — the highpass removes DC and slow drift, the lowpass
  smooths fast motion (an ideal band-limit cascade).
- Validation: both corners must sit in `(0, Nyquist)` and satisfy
  `lowCutoffHz < highCutoffHz`; equal or swapped corners refuse `RANGE`.
  Missing or non-finite explicit rate on the samples path refuses `BAD_INPUT`
  like `filterSamples`; overflow to a non-finite sample refuses `RANGE` from
  the shared recursion before any non-finite value escapes.
- Zero-delay priming: each section is primed from its first input, so a
  constant stream comes out **identically zero** (the highpass annihilates DC
  exactly at every sample) — the cascade is a true band-pass on constants.

Evidence from the demo / evidence bundle (128 Hz grid, `jitterWalk`):

- `bandLimitControl(jitterWalk, { lowCutoffHz: 2, highCutoffHz: 12 })` agrees
  with chaining `filterControl(highpass@2)` then `filterControl(lowpass@12)`
  to a maximum difference of `0` (same recursions, same order, bit-identical).
- A constant stream of 16 threes comes out all zeros; all 16 samples exact.
- 6 Hz steady-state gain measured over the second half of a 2048-sample sine
  (RMS·√2, 48 exact cycles): `0.8104` versus the hand product of the two
  stages `0.8104` (relative error < `1e-4`) — where the highpass magnitude is
  `(1 - alphaLow)·2 sin(w/2) / |D_low|` (the `(1 - alpha)` factor matters) and
  the lowpass is `alphaHigh / |D_high|`.

Tests T12–T14 (`tests/baby_maths_filter.test.ts`): hand recursion oracle from
the closed-form alphas, bit-identical equality with the two shipped sections
chained, constant streams identically zero (including at a 0.001 Hz low
corner), steady-state gain vs the hand product within 1% (the earlier draft
missed the `(1 - alpha)` numerator factor of the highpass; the measured 0.8104
exposed it), refusals (equal/swapped corners, zero low corner, high corner at
Nyquist, NaN rate as `BAD_INPUT`, missing rate, overflow), and the control
record contract (same t grid, envelope copied unfiltered, frozen record and
points, generator/method strings, explicit rate agrees with grid rate). Index
Layer C docs + diagnostics + contribution `mustExport` updated. Demo §9l adds
`bandLimit` to the evidence bundle (`lab_evidence.json` fingerprint `c247e54e`,
superseding `3a6a8f0a`) with two replay gates in `verify.mjs`. `npm test`
591/591 pass.

## Batch 13: one-pole design inverse — cutoff from smoothing alpha (`onePoleCutoffHz`)

The one-pole lowpass recursion `y[k] = y[k-1] + alpha (x[k] - y[k-1])` is the
same update as `signal.expSmooth` (`alpha v + (1 - alpha) prev`). A renderer
working with smoothing factors can now convert them to a cutoff that
`filterControl` and the sample filters accept:
`onePoleCutoffHz(alpha, sampleRateHz) = -fs ln(1 - alpha) / (2 pi)`, the
exact inverse of `onePoleAlpha(cutoffHz, sampleRateHz) = 1 - exp(-2 pi fc/fs)`.

Admissible alpha sits in `(0, 1 - exp(-pi))`, where `1 - exp(-pi)` ~ 0.956786
is the Nyquist edge (alpha at or above it implies a cutoff at or above
Nyquist and refuses `RANGE`). Alpha = 1 would mean an infinite cutoff; alpha
so small that `1 - alpha` rounds to 1 and the cutoff underflows to 0 also
refuses `RANGE`. Non-finite or non-positive sample rates refuse the same way.

Evidence from the demo / evidence bundle (128 Hz grid):

- alpha `0.25` -> cutoff `5.8606` Hz (`-128 ln(0.75) / 2 pi`); back through
  `onePoleAlpha` to `0.250000` (exact to rounding, error < `1e-12`).
- On a ten-point test walk the lowpass `filterSamples` run at that cutoff
  agrees with `expSmooth(x, 0.25)` to a maximum absolute difference of
  `2.78e-17` (double rounding of the two algebraically equal updates).

Tests T11 (`tests/baby_maths_filter.test.ts`): independent hand inverse oracle
for six alphas, alpha round trip, `expSmooth` recurrence agreement on a
non-constant walk, the Nyquist edge admitted just below and refused just
above, and the refusal matrix (alpha 0, negative, NaN, 1, subnormal 1e-300
whose cutoff underflows; sample rate 0, negative, NaN). Index Layer C docs
and diagnostics updated; the contribution `mustExport` list covers the new
name. Demo §9k adds `onePoleDesign` to the evidence bundle
(`lab_evidence.json` fingerprint `3a6a8f0a`, superseding `dc1c6ee7`) with two
replay gates in `verify.mjs`. `npm test` 588/588 pass.

## Batch 12: design helpers — bandwidth to Q (`biquadQForBandwidth`, `biquadBandwidthHz`)

A renderer can now ask for a resonance width in Hz around a cutoff instead of
an abstract quality factor. The band is centred geometrically on `cutoffHz`,
so its octave span is `BW = (2/ln2) asinh(df / (2 fc))` and the RBJ cookbook
relation `q = 1 / (2 sinh((ln2/2) BW w0 / sin w0))` collapses to
`q = 1 / (2 sinh(asinh(df / (2 fc)) w0 / sin w0))`; the inverse is
`df = 2 fc sinh(asinh(1 / (2 q)) sin w0 / w0)`. Both helpers share the
`(0, 32]` resonance cap and the `(0, Nyquist)` cutoff domain with the
sections and refuse out-of-domain inputs with `RANGE`.

Evidence from the demo / evidence bundle (128 Hz grid):

- 2 Hz at 8 Hz -> q `3.8974`; back to `2.000000` Hz; measured -3 dB width of
  the realised bandpass (half-power crossings read from `biquadGain`) is
  `1.9939` Hz (-0.30%).
- 8 Hz at 32 Hz -> q `2.5368`; measured `7.9105` Hz (-1.12%).
- Cap edge: 0.25 Hz at 8 Hz -> q `31.1838` (under the cap; 0.2 Hz would need
  q ~ 38.98 and refuses `RANGE`).

Honest scope of the accuracy claim: the relation is exact as a design
identity (forward and inverse round-trip to rounding) and pins the unity-gain
peak exactly at `cutoffHz`; the realised digital -3 dB width matches the
request within about 1% while the cutoff stays at or below fs/4, and warps
wider as the cutoff approaches Nyquist (RBJ bilinear prewarping only pins fc).
Each measurement scans 20 000 frequency points with linear interpolation on
the crossing; it is the evidence the claim rests on, not a theorem.

Tests T16–T17 (`tests/baby_maths_biquad.test.ts`): independent hand cookbook
oracle, forward and inverse round trips, monotonicity (wider band, lower q),
cap-edge unit peak at fc, measured -3 dB widths within 1% / 2%, and the
refusal matrix. Index Layer C docs and diagnostics updated; the contribution
`mustExport` list covers both names. Demo §9j adds `biquadDesign` to the
evidence bundle (`lab_evidence.json` fingerprint `dc1c6ee7`, superseding
`d5a9ec21`) with two replay gates in `verify.mjs`. `npm test` 587/587 pass.

## Batch 11: numerical-quality pass (overflow refusal and degenerate-cutoff refusal)

Two long-standing numerical hazards in the recursive families are now explicit
refusals instead of silent corruption:

- **Overflow to non-finite.** `filterSamples` / `filterControl` and
  `biquadSamples` / `biquadControl` accept any finite input stream, but an
  extreme finite input (opposite `1e308`-scale extremes, `1.7e308` in the
  direct form) can overflow an intermediate to `Infinity`/`NaN`. Both runners
  now check state and output after every sample and refuse `RANGE`
  ("... output overflowed to a non-finite value at sample k: finite inputs are
  too large for this section") before any non-finite sample can escape —
  no partial frozen record is ever returned.
- **Degenerate tiny cutoffs.** A cutoff so small relative to the sample rate
  that `alpha = 1 - exp(-2 pi fc / fs)` rounds to 0 (one-pole) or
  `1 - cos w0` rounds to 0 (biquad at `fc ~ 1e-8 Hz` on a 128 Hz grid) silently
  did nothing or produced `0/0 = NaN` in the steady-DC prime. Both now refuse
  `RANGE` ("cutoffHz ... is too small relative to sampleRateHz ..."), and this
  check lives inside the shared alpha / coefficient validation so
  `onePoleAlpha`, `onePoleGain`, `onePoleResponse`, `biquadCoefficients`,
  `biquadGain` and `biquadResponse` refuse consistently. Just above the edge
  (`1e-12 Hz` one-pole, `1e-6 Hz` biquad on 128 Hz) the section still exists
  and stays finite.

Subnormal inputs (`Number.MIN_VALUE`) stay finite through every section kind:
priming keeps a constant subnormal lowpass stream exact, the highpass returns
exact zeros on it, and a decaying subnormal tail stays finite and
non-negative. Subnormal tails from normal inputs need more than the 4096-point
ceiling before reaching the subnormal range, so they are out of scope for a
single bounded call and are documented rather than tested.

Tests T10 (`tests/baby_maths_filter.test.ts`) and T15
(`tests/baby_maths_biquad.test.ts`): overflow refusals for both kinds, tiny
cutoff refusals through the alpha/coefficient path, edge coefficients finite,
subnormal streams finite through all six biquad kinds. Index Layer C docs and
diagnostics hints updated for both families. The demo/evidence bundle is
unchanged (`lab_evidence.json` fingerprint `d5a9ec21`). `npm test` 585/585
pass.

## Batch 10: one-pole phase and group delay (`onePoleResponse`)

`onePoleResponse(freqHz, spec)` gives the one-pole family the same frozen
response triple that batch 9 added for biquad sections (same spec plus
explicit `sampleRateHz` contract as `onePoleGain`):

- `magnitude` — `|H(e^jw)|` (matches `onePoleGain` to 1e-12)
- `phaseRad` — phase of `H(e^jw)` in `(-pi, pi]`
- `groupDelaySamples` — `-d(phase)/dw` in samples, analytic: the lowpass delay
  is `Im(D'/D) = beta (cos w - beta) / |D|^2` with `D = 1 - beta e^{-jw}`,
  `beta = 1 - alpha`; the highpass is the complement `H = beta (1 - e^{-jw}) / D`
  whose numerator contributes `1/2`, giving `1/2 + tau_lp`
- `groupDelaySeconds` — `groupDelaySamples / sampleRateHz`

The one-pole lowpass delay is positive at low frequency (`beta/(1-beta)` at DC,
17.75 samples here) and turns negative near Nyquist (`-beta/(1+beta)`, phase
returning to 0) — a true property of the discrete recursion, not a defect.
The highpass delay at Nyquist is `alpha/(2(1+beta))`. At the demo carrier
(0.25 Hz, cutoff 1.5 Hz, 128 Hz grid) the lowpass lags 0.1591 rad / 12.72
samples and the highpass leads with phase +1.4056 rad and 13.22 samples delay.

Refusal before value: `freqHz` finite and `>= 0`; missing explicit rate
`BAD_INPUT`; where the highpass numerator vanishes (DC and integer multiples
of the sample rate) `RANGE`, since phase and group delay are undefined at that
zero.

Tests T8–T9 (`tests/baby_maths_filter.test.ts`, 9 tests now): central-difference
oracle on the hand-derived phase (both kinds × five frequencies, 1e-12 phase /
1e-3 sample tolerance), agreement with `onePoleGain`, structural identities
(DC +1 / delay `beta/alpha`; Nyquist closed forms; highpass DC refusal), and
refusals. Demo `9i` records the responses; `verify.mjs` gains 2 batch-10
replay gates; `lab_evidence.json` regenerated (fingerprint `d5a9ec21`).
`npm test` 583/583 pass.

## Batch 9: phase and group delay (`biquadResponse`)

`biquadResponse(freqHz, spec)` returns a frozen response summary at one
frequency for any biquad section (same spec and explicit `sampleRateHz`
contract as `biquadGain`):

- `magnitude` — `|H(e^jw)|` (matches `biquadGain`).
- `phaseRad` — phase of `H(e^jw)` in radians, normalised to `(-pi, pi]`.
- `groupDelaySamples` — `-d(phase)/dw` in samples (positive means the output
  lags the input), computed analytically from the exact recursion coefficients
  (`Im(N'/N - D'/D)`), not a numeric derivative.
- `groupDelaySeconds` — `groupDelaySamples / sampleRateHz`.

So a renderer can see how far behind its input the filtered signal is at the
carrier: in the demo the Butterworth `lowpass2` at 1.5 Hz lags 0.25 Hz by
19.72 samples (154 ms at 128 Hz), and the `allpass` at its cutoff has phase
-pi (unit magnitude everywhere) with 54.37 samples of delay.

Refusal before any value: `freqHz` must be finite and `>= 0`; a missing
explicit rate is `BAD_INPUT`; a frequency where the numerator vanishes (a
notch exactly at `cutoffHz`) refuses `RANGE` because phase and group delay are
undefined there — `biquadGain` still reports its zero magnitude there.

Tests T12–T14: central-difference oracle on the hand-derived phase (four
section kinds at five frequencies, 1e-12 phase / 1e-3 sample tolerance),
structural identities (allpass unit magnitude + phase pi at fc, bandpass
unity gain / zero phase / delay `2q/sin w0 = 1/alpha`, lowpass DC +1 with
positive delay), and refusals (notch zero, negative/NaN frequency, missing
rate). Demo `9h` records the response triple at the carrier and cutoff;
`lab_evidence.json` regenerated (fingerprint `c497c76a`) with 2 batch-9 replay
gates in `verify.mjs`. `npm test` 581/581 pass.

## Batch 8: notch, allpass and peaking sections (`biquad.ts`)

The RBJ cookbook section now covers the remaining response shapes on the same
"second-order" wire and honesty rules, with no new module and no new export:

- `notch` — band-stop with a true zero at `cutoffHz`: `b = [1, -2cos w0, 1] / a0`,
  still `a = [1 + alpha, -2cos w0, 1 - alpha] / a0` (measured `|H(fc)| = 2.2e-14`,
  DC and Nyquist unity).
- `allpass` — `b = [1 - alpha, -2cos w0, 1 + alpha] / a0`: unit magnitude at
  every frequency, phase shifts through the cutoff. Test-pinned `|H(f)| = 1`
  to 1e-12 across 0–Nyquist.
- `peaking` — boost/cut around `cutoffHz` with an explicit `gainDb`:
  `A = 10^(gainDb/40)`, `b = [1 + alpha*A, -2cos w0, 1 - alpha*A] / a0`,
  `a = [1 + alpha/A, -2cos w0, 1 - alpha/A] / a0`, so `|H(fc)| = A^2 = 10^(gainDb/20)`.
  `gainDb` is required for peaking, capped at +/-36 dB, and refused on every
  other kind. The gain is exact at the cutoff and returns to unity at DC and
  Nyquist (bilinear prewarping caveat applies away from `cutoffHz` as before).

Same contracts as batch 7: `biquadCoefficients` (with a z-plane pole stability
check before any sample is drawn), `biquadGain`, `biquadSamples`,
`biquadControl` (filters `x` only, copies the envelope unfiltered, states the
exact coefficients to 17 digits; peaking generator suffix adds `dB<gainDb>`).
Steady-DC priming means a constant passes notch, allpass and peaking unchanged
to within double rounding. Demo `9g` adds a 6 dB peaking walk and a notch walk
over the same seeded jitter field; `lab_evidence.json` fingerprint `452caa88`.
Tests T8–T11 (hand-derived cookbook coefficients for all new kinds, notch
zero / allpass unit magnitude / peaking `A^2` including time-domain
demodulation, constant streams unchanged, refusal of missing/NaN/over-cap/
misplaced `gainDb`, dB-tagged generators). `npm test` 578/578 pass.

## Batch 7: resonant two-pole sections (`biquad.ts`)

- **`biquadSamples`** filters a bounded finite stream through the RBJ cookbook
  bilinear-transform section: `lowpass2`, `highpass2` and `bandpass` (0 dB
  peak) with an explicit resonance `q <= 32`,
  `y[k] = b0*x[k] + b1*x[k-1] + b2*x[k-2] - a1*y[k-1] - a2*y[k-2]`.
- **`biquadControl`** applies the same section to the `x` channel of any frozen
  `control-signal.v1` record on its own uniform grid, copies the envelope
  unfiltered and states the exact coefficients (17 significant digits) and the
  steady-DC priming in the `method` string.
- **`biquadCoefficients`** and **`biquadGain`** expose the normalised section
  and its analytic steady-state magnitude `|H(e^jw)|`, so a renderer can check
  resonance before drawing a sample.
- Honesty rules carry over from batch 6: cutoffs must stay in (0, Nyquist),
  `q` must be finite, positive and at most 32, stability is verified on the
  z-plane poles before any sample is drawn, and a refusal happens before the
  first sample. Direct form II transposed with steady-DC priming makes a
  constant steady from the first sample (within double rounding) and kills DC
  exactly for `highpass2`/`bandpass`. Bilinear frequency prewarping is stated:
  exact at `fc`, approximate elsewhere.
- Demo `§9f` runs the seeded jitter walk through a Butterworth `lowpass2`
  (max step 0.0140 versus 0.0447 for the one-pole at the same cutoff) and a
  `bandpass`, records the analytic carrier gain and the exact DC kill; the
  `biquad` section of `lab_evidence.json` replays from the shipped modules
  (fingerprint `7d90fc42`), and `tests/baby_maths_biquad.test.ts` checks the
  cookbook against a hand re-derivation, hand-iterated step responses, exact
  steady-DC algebra and synchronously demodulated resonance gain.

## Batch 6: one-pole recursive filters (`filter.ts`)

- **`filterSamples`** smooths or brightens a bounded finite stream with the
  classic one-pole recursion `y[k] = y[k-1] + alpha * (x[k] - y[k-1])`,
  `alpha = 1 - exp(-2*pi*fc/fs)`, lowpass and highpass, cutoff in Hz.
- **`filterControl`** applies the same filter to the `x` channel of any frozen
  `control-signal.v1` record on its own uniform grid and copies the envelope
  through unfiltered; the output is a fresh frozen wire record a Connect or
  Graphics adapter can consume directly.
- **`onePoleGain`** exposes the steady-state magnitude response so a consumer
  can reason about attenuation cheaply before committing a cutoff.
- Honesty rules: cutoffs must lie in `(0, Nyquist)`; a refusal happens before
  any sample is drawn; the state is primed from the first sample
  (zero-delay); every output record states its exact difference equation.
- Demo §9e smooths the seeded jitter walk (raw max step 0.1985 down to
  0.0447 at a 1.5 Hz cutoff) and proves the DC-kill exactly; `verify.mjs`
  replays the filter section byte-for-byte from the shipped modules.

## Batch 5: beat-domain sampling (`beat.ts`)
- **`sampleAtBeats`** bridges any frozen `control-signal.v1` record to Music's
  exact rational beat clock: probes evaluate the channel at beats `{n, d}`
  through a `{tempoBpm}` rational tempo, in `linear-interp` mode (holding the
  nearest endpoint, flagged `clamped`, outside the signal span) or
  `step-fold` mode (last sample at-or-before the beat, `0` before the first –
  the `gfx.event_fold_value` semantics, so renderers treat control channels
  and event folds uniformly). Every beat validates before any probe is drawn;
  a malformed beat refuses the whole record. `beatSeconds({n, d})` is the
  honest one-beat duration helper used by the fold's own consumers.

## Batch 4: path traces (`trace.ts`) and the Velvet Funk cartridge

- **`traceControl`** samples analytic planar paths (circle, logarithmic
  spiral, Lissajous) on a fixed `dt` grid and emits the x/y position channels
  as frozen `baby.maths.control-signal.v1` records — the same wire the
  Connect control adapters read. Radii and amplitudes are validated inside
  `(0, 1]` before any sample is drawn, so coordinates stay in `[-1, 1]` by
  construction; the envelope stays 1 because the shape IS the signal.
- **`fieldAlongPath`** evaluates any validated 2-D field tree at the same
  points: scalar fields give a value stream, V2 fields give per-frame
  displacement vectors — recorded exactly as evaluated (no normalisation, no
  clamping), and one non-finite value refuses the whole record.
- **`velvet_cartridge.mjs`** is the bespoke record set Pi Graphics requested
  for the designed-together Velvet Funk composition (issue #4): a triangle
  LFO aligned to Music's 36 quarter-beats @ 98 bpm on an 80-per-beat push
  grid (every onset lands on sample `80k`), the underdamped phase-plane
  spiral as 513 frozen `[x, y]` pairs plus its draw-on `dampedControl` record,
  an ADSR breathing envelope over the piece, and the radial stipple flow
  field `sin(3r)` with a hand-checked gradient probe. Batch 5 regenerated it
  on Music's corrected timebase: the 150 exact fold onsets from
  `velvet_funk.fold.json` (@ `801bd42`) are embedded verbatim — the push is
  per-section (A +1/80, B +1/30, C +1/60, fill opens with 2 beats of rest) —
  and all three channels are sampled AT those exact rational beats by
  `sampleAtBeats` (linear-interp), so per-onset values carry zero
  interpolation drift. The script self-verifies on every (re)generation and
  writes `velvet_cartridge.json` with a canonical fingerprint (this build:
  `0e3e3d21`); `verify.mjs` replays the onset samples byte-identically.
