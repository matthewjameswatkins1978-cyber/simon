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
  field `sin(3r)` with a hand-checked gradient probe. The script
  self-verifies on every (re)generation and writes
  `velvet_cartridge.json` with a canonical fingerprint (this build:
  `c95b2793`). Timebase assumptions are stated inside the artifact: correct
  us once and the file regenerates.
