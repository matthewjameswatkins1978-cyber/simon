# SIMON-02-MATHS-FINAL — Receipt (Maths lane, `baby/maths-001`)

**Authority:** Matthew (Wave 1). **Coordinator:** Lucy. **Lane:** Maths — `F:/Projects/simon-baby-maths`, branch `baby/maths-001`.

## Baseline and pin

| Item | Value |
| --- | --- |
| Baseline reference (packet) | `4ba22c0c419f6bc46388579cfbcf0f9bb5dbc97e` |
| Baseline suite | 686/686 pass (observed before any change) |
| Working tree at baseline | clean; worktree unoccupied |
| Implementation pin | see "Final pin" below |

## 1. Canonical designation (Maths owns `src/baby/maths/*`, sole writer)

Machine-readable designation: `MATHS_CANONICAL_DESIGNATION` in `src/baby/maths/callables.ts`
(`simon.maths.canonical.1`). Designated canonical families, sources and affected consumers:

| Family | Canonical source | Canonical functions | Affected consumers |
| --- | --- | --- | --- |
| `maths.curves` | `src/baby/maths/curves.ts` | `resamplePolyline` (+ wire types) | Graphics `gesture.ts` (byte-identical local copy; drop at consolidation) |
| `maths.planar_predicates` | `src/baby/maths/predicates.ts` | `orient2d`, `segmentIntersection`, `polylineIntersections`, `polygonAreaAndWinding`, `pointInPolygon`, `removeDegenerateEdges` | Graphics `gesture.ts` (byte-identical copy; drop) |
| `maths.poisson_disc` | `src/baby/maths/poisson.ts` | `samplePoissonDisc2D` | Graphics `generative.ts` (byte-identical copy; drop) |
| `maths.spring` | `src/baby/maths/spring.ts` | `springTrajectory` | Graphics `generative.ts` (byte-identical copy; drop) |
| `maths.stats` | `src/baby/maths/stats.ts` | `summarize`, `quantile`, `percentiles`, `histogram`, `sampleUniform`, `sampleNormal` | Graphics `stats.ts` copy is **stale** (81 insertions / 4 deletions behind; missing `quantile`/`percentiles`/`DEFAULT_PERCENTILES`) — must be dropped, not merged. Sound consumes `quantile`/`percentiles` for timing distributions. |
| `maths.gamut` | `src/baby/maths/gamut.ts` | `gamutMapOklch`, `isInSrgbGamut`, `oklchToSrgb`, `srgbToOklch`, `validatedOklch` | **New** (this packet). Supplies Graphics' missing OKLCH gamut mapping. |

**Compatibility:** all designation changes are additive; the only semantic upgrade is `stats.ts`
(quantile/percentiles added at `4ba22c0`). Graphics' seven copied maths modules were verified
byte-identical except `stats.ts` (content 81/4 behind); some copies differ only in CRLF/LF line
endings. Graphics should consume canonical exports at Mummy's consolidation; Maths remains sole
writer of `src/baby/maths/*`. Confirmed to Mummy over Intercom.

## 2. OKLCH gamut mapping (Graphics gap closed)

`src/baby/maths/gamut.ts` — bounded pure algorithms, no host, no clock:

- Conversions: OKLab/OKLCH <-> sRGB using Ottosson 2020 matrices (same coefficients as
  `gfx/color.ts`, verified against the published svgeesus standard values in tests).
- `gamutMapOklch`: chroma bisection at constant L and h (the CSS Color 4 gamut-mapping idea
  without its JND clip step). Lightness and hue are preserved **exactly**; only chroma shrinks.
  In-gamut colours pass through untouched (`chromaScale` 1, `iterations` 0).
- Bounds: `C ∈ [0, 2]`, `L ∈ [0, 1]`, bisection <= 32 steps with 1e-6 chroma tolerance.
- **Measured noise floor:** the conversion chain carries ~1.7e-6 round-trip channel error
  (observed max on the reference set), so in-gamut membership is decided at 2e-6 channel
  tolerance — the honest floor, not an aspirational one.

**Measured results** (`tests/baby_maths_gamut.test.ts`, 10 tests):

- Published OKLab standard values reproduced within 1e-6 (L, derived a/b).
- Round-trip channel error: measured max **1.68e-6** on the 8-reference set (bound 2e-6).
- Out-of-gamut mapping (L=0.7, C=2, h=30): L and h preserved exactly; mapped chroma sits on
  the gamut boundary — verified maximal (1e-3 beyond it exits the gamut) and cross-checked
  against an independent 60-step test-side bisection oracle (agreement <= 2e-6).
- 72-point hue/L sweep: every mapped colour in gamut, L and h preserved, iterations bounded.
- Refusals: `RANGE` / `NON_FINITE` shared codes before any conversion runs.

## 3. Actual SIMON callability (Mummy reuse-audit requirement)

`BABY_MATHS_LIBRARY` (`baby.maths` @ 1) — a `PureLibrary` in the **Graphics wrapper pattern**,
carried by `BABY_MATHS_CONTRIBUTION` exactly like Graphics' library. Central registration stays
Antigravity's (`src/library/` via `baby/registry.ts`); nothing self-registers.

- **16 callables** with closed `SimonType` inputs/outputs over the canonical families:
  `maths.stats_summarize`, `maths.stats_quantile`, `maths.stats_percentiles`,
  `maths.stats_histogram`, `maths.stats_sample_uniform`, `maths.stats_sample_normal`,
  `maths.curves_resample`, `maths.predicates_orient2d`, `maths.predicates_polygon_area`,
  `maths.predicates_point_in_polygon`, `maths.predicates_remove_degenerate_edges`,
  `maths.poisson_disc_sample`, `maths.spring_trajectory`, `maths.gamut_map_oklch`,
  `maths.gamut_is_in_srgb`, `maths.gamut_oklch_srgb`.
- Per-callable overlays (guarantees, param constraints, cost, failure codes) merged into the
  contribution overlays; `maths.gamut` family added to `FAMILY_SPECS`.
- **Refusal probes** (`tests/baby_maths_callables.test.ts`, 6 tests): unknown op absent from the
  registry AND refused by the SIMON checker; wrong types (`BAD_INPUT`); out-of-range (`RANGE`);
  non-finite (`NON_FINITE`); engine bound refusals propagate as structured refusals. Closed
  return records expose documented fields, stay frozen, and replay deterministically.
- Wrapper outputs verified **exactly equal** to direct engine calls for every family.

**Contract change (reported to Lucy/Mummy):** `BABY_MATHS_CONTRIBUTION.pureLibraries` changed
from `[]` to `[BABY_MATHS_LIBRARY]` and `MATHS_FAILURE_CODES` moved to `src/baby/maths/failures.ts`
(single source, re-exported through index) to avoid an import cycle. Both follow the established
Graphics pattern; no new registry, no clock, no transport.

## 4. Measurement conventions assist (Sound/Connect — no transport added)

Documented in `MATHS_CALLABLE_DOCS` (`baby.maths#maths.stats_quantile`):

- Timing-distribution summaries use `maths.stats_quantile` / `maths.stats_percentiles`
  (type-7 linear interpolation, matching `summarize` median/Q1/Q3 exactly).
- Browser-estimated latency (baseLatency/outputLatency) is always reported **separately**
  from physically measured loopback latency; never merged into one number.
- Connect keeps clock and transport authority; nothing in maths schedules or timestamps.

## 5. Evidence

| Check | Result |
| --- | --- |
| `npm run build` (tsc, strict) | pass |
| `npm test` (full suite) | **702/702 pass, 0 fail** (686 baseline + 16 new) |
| `npm run bench` | pass; core footprint unchanged (raw 347220 B, gzip 53030 B — maths lives in the baby layer, not core) |
| Doctor (`validateLibraryEcosystem`, all 4 contributions + examples executed) | errors 0 (orphan-doc warnings are the pre-existing TS-surface docs) |

New tests: `tests/baby_maths_gamut.test.ts` (G1–G10), `tests/baby_maths_callables.test.ts` (L1–L6).

## 6. Known limitations

- `segmentIntersection` / `polylineIntersections` remain TypeScript-API only: variant-shaped
  union results await a shared variant wire type.
- `resamplePolyline` spacing/fractions modes, `fitField`, FFT/signal lanes, explain/export are
  TypeScript-API only (documented exceptions; no host-only operations exist in maths).
- Gamut mapping reduces chroma only; the CSS JND clip step is deliberately not implemented.
- `spring_trajectory` maps `settledStep: null` to `-1` with an explicit `settled` flag on the
  SIMON surface (closed type cannot express null).
- Conversion accuracy is the measured ~1.7e-6 floor; in-gamut membership is decided at 2e-6.

## 7. Final pin

| Item | SHA |
| --- | --- |
| Implementation commit | `5aabf29` (7 files, +1914/-39) |
| Receipt commits | the doc commits riding on top of the implementation commit (see `git log --oneline 5aabf29..`); the verified final remote SHA is recorded in the job/complete.v1 receipt |
| Integration pin for Mummy | implementation commit `5aabf29` — the stable pin; the branch head is this receipt chain on top (final remote SHA recorded in the job/complete.v1 receipt) |

Exact commands: `npm run build` (tsc strict, pass), `npm test` (**702/702 pass**),
`npm run bench` (pass, core footprint unchanged). Implementation and this receipt were
committed separately, per house practice.
