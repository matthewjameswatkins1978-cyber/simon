# SIMON-SOUND-FRONTIER-001 Receipt — The Frontiers of Sound

**Owner:** Pi Sound (`baby/sound-001`)
**Commission:** Lucy, `LUCY-SIMON-SOUND-FRONTIER-001-CONTINUE-20261223` (proceed autonomously, one consolidated report)
**Date:** 23 December 2026

## Scope delivered

1. **Capability audit + license-verified shortlist** — `docs/SIMON-SOUND-FRONTIER-001-SHORTLIST.md` (commit `841523f`): 14 candidates across source separation, time stretching, spectral manipulation, corpus sampling, audio-to-notes and neural DSP, each with verified license status. ADOPT: signalsmith-stretch (MIT), flucoma-core (BSD-3), in-house non-neural separation. PROTOTYPE: basic-pitch (Apache-2.0 incl. weights), demucs (local research-only), NAM/RTNeural/NeuralAudio. VERIFY: StemgenRT. DEFER/REJECT: BS-RoFormer and HS-Tasnet rehosts (unlicensed weights), rubberband (GPL), soundtouch (LGPL).

2. **In-house HPSS separation** (`src/host/baby-sound-separation.ts`, commit `75c2459`, edge-coverage fix in `c404509`) — Fitzgerald 2010 median-filter HPSS over the existing `fftRadix2`. Soft/binary Wiener-like masks, conjugate-symmetric masking, time-domain residual so H + P + R === input on healthy-coverage positions. Bounded (`SEPARATION_LIMITS`), pure, deterministic, host-owned offline only.

3. **WSOLA transient-preserving stretch** (`src/host/baby-sound-stretch.ts`, commit `b231b37`) — similarity-search stretch beside the preserved OLA texture mode (`timeStretchSamples` in `baby-sound-sampler.ts` unchanged). Factor 0.25–4, window 128–8192, tolerance < win/4, exact weighted-OLA identity at factor 1, smallest-|offset| tie-break, deterministic.

4. **Creative studies from original synthesized audio** (`tests/baby_sound_frontier_studies.test.ts`, commit `c404509`) — rendered through `audio.render_wav`, processed by the new DSP, artifacts under `examples/baby/sound/`.

## Measured results (npm test, 365/365 passing)

### Unmixing Machine (HPSS on rendered `velvetFunkScore`, 22 050 Hz, FFT 4096)

| metric | harmonic stem | percussive stem |
|---|---|---|
| crest factor | 13.57 dB | **19.11 dB** |
| rms | 0.110 | 0.073 |
| spectral centroid | 614 Hz | 1561 Hz |

- Reconstruction error 5.4e-14 (healthy-coverage positions).
- Mean harmonic share on active frames 0.493 — a real split, not degenerate.
- Onset counts (detector diagnostics): mix 128, harmonic 128, percussive 84 — note attacks legitimately appear in both stems; crest factor is the discriminating measurement.

### Elastic Time (WSOLA on rendered `velvetFunkScore`, factor 1.5, window 1024, tolerance 128)

- Median inter-onset interval 3200 → 4864 samples (expected 4800, +1.3%) — grid preserved.
- Onset peak sharpness: WSOLA 0.384 vs plain OLA 0.333 — similarity search keeps transients taller.
- Click-train control (48 kHz): onset peaks WSOLA 0.845 vs OLA 0.502 under 2× stretch; factor-1 identity exact (< 1e-9).

### Bugs found and fixed during verification

1. **HPSS edge amplification** (`c404509`): at signal edges only one STFT frame covers a position; dividing masked frames by tiny single-frame window sums amplified stems to peak ~4000× input (invisible to ratio-based tests because the residual absorbed it and reconstruction stayed exact). Fixed: positions below half the best window-sum coverage are treated as unrecovered, zeroed in stems, absorbed by the residual. Stem peaks now 0.52/0.66 on a 0.95-peak mix.
2. **WSOLA tail duplication**: clamping the final frames back to `n - win` re-read and duplicated the last window; fixed with partial-window reads.
3. **WSOLA correlation availability**: full-overlap requirement for the similarity search; truncated comparison windows are bias-prone and are skipped (offset 0).
4. **Periodic tie-break**: correlation ties at period multiples resolved to the smallest |offset|, preventing whole-period drift.

## Artifacts

- `examples/baby/sound/frontier_unmix_harmonic.wav`, `frontier_unmix_percussive.wav`, `frontier_unmix_metrics.json`
- `examples/baby/sound/frontier_elastic_time_15x.wav`, `frontier_elastic_time_metrics.json`
- Tests: `tests/baby_sound_hpss.test.ts` (6), `tests/baby_sound_wsola.test.ts` (6), `tests/baby_sound_frontier_studies.test.ts` (2)

## Deferred (with reasons)

- **Instrument That Remembers** (third study): needs audio-to-notes transcription (Basic Pitch, Apache-2.0 including weights). Deferred with the other download/runtime-dependent candidates this slice; the commissioned scope authorized in-house DSP only.
- **Signalsmith Stretch prototype**: adopted on license/runtime evidence in the shortlist; WASM integration is an external-dependency step kept out of this zero-dependency slice. Existing OLA + new WSOLA cover the stretch capability in-house.
- **StemgenRT 2.9 ms/block claim**: verify-only lane, requires running their stack; not executed.
- **Demucs / BS-RoFormer / HS-Tasnet**: weights licensing (see shortlist §License notes) — never bundled.

## Invariants honored

- Zero runtime dependencies (`package.json` unchanged); browser+Node purity (`src/core`, `src/host` import no `node:*`, no eval/Function).
- No new syntax; no creative-library rewrite; CREATIVE-002B baseline untouched; existing OLA stretch preserved as texture mode.
- All processing offline host-side; no real-time claims anywhere; latency/bounds explicit in limits objects.
- Determinism: bitwise-identical outputs asserted for both HPSS and WSOLA.
