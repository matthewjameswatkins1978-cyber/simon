# FINDINGS — SIMON-MUSIC-006 (Round 6)

Commission: SIMON-MUSIC-006 — *Frontier and Forgotten Musical Algorithms*.
Authority Matthew; commissioner Lucy; mode experimental research. Work is
confined to `research/music/round6/` on `research/music`; no production edits,
merges, dependencies, paid calls, or large downloads. Labels: **[E]**
established/observed fact · **[X]** directly measured/executed this round ·
**[H]** hypothesis · **[S]** speculation. Subjective quality is **not** claimed;
no audio was auditioned by a human or model.

## M6-1. Production snapshot and the integration niche

**[E]** Read-only inspection of snapshot
`f8140aefcbdb75988b1be4dae252c891e129b612` (SIMON-TEST-001) and design
`design/simon-0.1-roadmap` @ `6990a09` shows:

- `std.music` has 14 functions including `scale_degree_edo`, `scale_chord`
  (fixed `[0,2,4]` triad), `step_to_hz*`, `wrap_step`, and `voice_lead`
  (sorted-L1 per-transition concrete-step assignment raising `LENGTH_MISMATCH`
  on unequal voice counts). There is no global constrained voice-leading,
  guitar fretboard model, style/parallel constraint, or explicit error-result
  contract.
- `std.pattern` has `note/rest/onsets/rotate/reverse/transpose/invert/euclid/
  query_window/stack/with_pitches/scale_time/canon/chord/track/arrange`; there
  is no oscillator or DSP synthesis function in `src/stdlib`.
- Native module syntax (`LIBRARY-002`) is present at this snapshot and the
  creative console host exposes `console.play_tone` (Web Audio action) plus
  `musical_pattern` presentation requiring capability `music.tone`; no stdlib
  renderer or oscillator exists, and `renderPermitted` remains a separate
  capability question. This confirms the research niche: musical intelligence
  is currently per-transition/sorted, and synthesis is host-side playback of
  instrument names with no measured anti-aliasing stage.
- No source from `F:\Projects\simon` was modified or imported; Round 6
  prototypes are standalone pure-JS reference code under Node v24.19.0.

## M6-2. Shortlist outcome (detail in `SHORTLIST.md`)

**[X]** Seven mechanisms were compared across historical and recent primary
sources. Selected for bounded prototypes:

1. **Global bounded constrained voice-leading DP** (Viterbi path optimisation
   over a bounded voicing domain, Tymoczko/chord geometry motivation, explicit
   voice registers/leaps, parallel intervals, spacing, and guitar fret
   span/position). Disposition: **RECOMMEND**.
2. **ADAA-LUT / ADAA2-LUT arbitrary-phase oscillator** (Chowning 1973 FM and
   Casio CZ 1984 phase-distortion historical waveforms, rendered through
   lookup-table antiderivative antialiasing after Parker et al. 2016 and
   Gabrielli & Squartini DAFx 2025). Disposition: **RECOMMEND**.

Deferred/rejected: extended Karplus–Strong/waveguides (DEFER to Round 7),
PolyBLEP/minBLEP (REJECT as primary; mature comparator), Chowning/Casio
waveforms (RECOMMEND as subsumed test family), Tymoczko orbifold geometry
(RECOMMEND as theory/baseline, not a widget), 2025 microtonal intonation
extraction preprint (DEFER; preprint uncertainty), groove/microtiming pattern
engine (DEFER; Round 5 already has exact-tick accents). No novelty was inferred
from abstracts; PDF fetch failures are disclosed in `SOURCES.md`.

## M6-3. Music-theory prototype — global bounded voice-leading DP [X]

Implemented in `prototypes/voicing.mjs` (candidate enumeration, weighted
cost model, bounded Viterbi DP, simple greedy baseline, relaxed global DP
baseline, explicit validation) and independently re-derived in
`prototypes/voicing_oracle.mjs` (independent candidate enumeration, constraint
checker, brute-force oracle for small cases, memoised oracle DP for larger
cases). No imports from production.

**Independent oracle evidence [X]:** across 3 fixed scenarios (`keyboard_12edo`,
`guitar_12edo`, `microtonal_19edo`), 6 seeds each of 3 seeded corpora
(`keyboard12`, `guitar12`, `micro19`), and brute-force small keyboard/guitar
cases, constrained DP cost matched the oracle **0 mismatches**; every
constrained solution had **0 constraint violations**; repeated solves were
deterministic. `oracleValidate` independently recomputed cost and constraints.
A bug in the oracle DP (double-counting last chord static cost) was caught by a
guitar mismatch (284 vs 272) and fixed before final evidence; the brute-force
and memoised oracle now agree.

**Fixed-scenario results (integer weighted cost: motion×10 + hand×2 + static
guitar span+sumFrets×1):**

| Scenario | Candidates/chord | Transitions tested | Constrained cost / viol | Strong relaxed DP cost / viol | Simple greedy cost / viol | Oracle DP | Constrained median |
|---|---:|---:|---:|---:|---:|---:|---:|
| keyboard I–vi–IV–V–I, 12-EDO, 4 voices, max leap 7, parallel [7,0] forbidden | 120,117,117,93,120 | 49,770 | **130 / 0** | 80 / 12 | 130 / 4 | 130 ✓ | 27.55 ms |
| guitar D/G/B/E, I–vi–IV–V–I, 12-EDO, max span 4, max leap 8 | 14,12,12,29,14 | 1,052 | **272 / 0** | 188 / 1 | 188 / 1 | 272 ✓ | 1.05 ms |
| microtonal 19-EDO I–vi–IV–V–I, 4 voices, parallel [11,0] | 120,117,117,93,120 | 49,770 | **210 / 0** | 160 / 12 | 250 / 2 | 210 ✓ | 33.16 ms |

**Seeded corpus (10 seeds each, 6-chord progressions with explicit tuning):**

| Corpus | Constrained median / max ms | Oracle mismatches | Constraint violations | Relaxed baseline violations | Mean cost constrained vs relaxed |
|---|---:|---:|---:|---:|---:|
| keyboard12 | 37.64 / 44.98 ms | 0 | 0 | 120 | 176 vs 104 |
| guitar12 | 1.15 / 1.77 ms | 0 | 0 | 13 | 270 vs 249.9 |
| micro19 | 38.27 / 46.50 ms | 0 | 0 | 108 | 283 vs 184 |

**Interpretation [X]/[H]:**
- Hard style/register/leap constraints raise optimum cost (keyboard 130 vs 80
  relaxed; 19-EDO 210 vs 160) but eliminate all violations. A lower-cost
  unconstrained assignment is not a substitute when voices must respect
  registers, leaps and parallel rules.
- Guitar candidate enumeration is naturally tiny (explicit open strings, fret
  range, max span), making constrained DP ~1 ms for 5 chords; keyboard/micro
  spaces with 120 candidates/chord cost ~28–38 ms in JS (49,770 transition
  tests), still offline-planning scale but the obvious optimization target
  (lazy transition evaluation / pruning / precomputed compatibility) is
  recorded for production.
- 19-EDO is a first-class explicit tuning: step space octave=19, parallel
  fifth = 11 steps; zero implicit 12-EDO fallback. Output carries
  `tuning.octaveSteps=19`.
- Limits are explicit and fail-closed: 6 voices, 32 chords, 2048 candidates/
  chord, 4,000,000 transitions; `INVALID_TUNING`, `INVALID_VOICES`,
  `INVALID_CHORDS`, `CANDIDATE_LIMIT`, `TRANSITION_LIMIT`, `INFEASIBLE`,
  `EMPTY_CANDIDATE_SET` are tested. Exact memory working set (candidate arrays +
  DP arrays) is 20,064 B for keyboard/micro scenarios and 3,056 B for guitar;
  observed heap delta after GC for a probe solve was ~7.17 MB (noisy runtime/
  JIT allocation, not claimed as algorithmic requirement).

## M6-4. Synthesis prototype — ADAA-LUT and ADAA2-LUT [X]

Implemented in `prototypes/synth.mjs`: explicit tuning/step→Hz, periodic
waveforms (`sine`, `pd` piecewise phase distortion with DC removal, `fm` with
integer ratio for periodic LUT), periodic antiderivative LUT (first order
`adaa-lut`, second-order `adaa2-lut` with one lookup per sample), naive
sampling, and 4× oversampling + 63-tap Blackman-windowed sinc FIR. Independent
oracle `synth_oracle.mjs` re-derives waveforms, table/ADAA outputs (max abs
diff < 1e-12 on tested sequences), signal stats, and direct-DFT spectral
metrics.

**Alias measurement method [E]/[X]:** 48 kHz, 8192-point FFT (bench/example;
the unit alias differential uses 2048-point FFT for speed with the same window
and mask), 4-term Blackman-Harris window; harmonic bins within ±4 bins of
integer multiples of `f0`; alias-to-harmonic power ratio in dB. Probe frequencies are exact
non-Nyquist-divisor FFT bins (357.4–4353.5 Hz) to avoid classifying folded
partials as harmonics (the divisor pitfall was observed and avoided). Metric
implementation was checked against an independent direct-DFT oracle on a known
signal (agreement < 0.25 dB; independent FFT power matches self-repeat exactly).

**Aggregate alias results over 27 alias-prone cases (naive > −80 dB) out of 40
wave×frequency cases [X]:**

| Mode | Mean alias-to-harmonic dB | Mean improvement vs naive |
|---|---:|---:|
| naive sampling | −32.85 dB | — |
| ADAA1-LUT (table 4096) | −38.94 dB | **+6.10 dB** |
| ADAA2-LUT (table 4096) | −43.85 dB | **+11.01 dB** |
| 4× oversampling + 63-tap FIR | −56.28 dB | **+23.44 dB** |

All 27 alias-prone cases showed `adaa1 < naive` and `oversample < adaa2`; 26/27
showed `adaa2 < adaa1` (one low-frequency `pd_b0.25` case was effectively
tied: −69.92 vs −69.94 dB, within 0.02 dB due the LUT floor). The **honest
negative** is that first/second-order ADAA-LUT is not as clean as 4×
oversampling + FIR
(~12 dB gap for ADAA2, ~17 dB for ADAA1), and low table sizes can be **worse
than naive** due interpolation error:

| LUT size (per wave) | LUT bytes | naive dB | ADAA1 dB | ADAA2 dB |
|---:|---:|---:|---:|---:|
| 256 | 2,048 | −77.95 | −56.13 | −47.31 |
| 512 | 4,096 | −77.95 | −69.83 | −63.35 |
| 1024 | 8,192 | −77.95 | −77.79 | −70.94 |
| 2048 | 16,384 | −77.95 | −81.75 | −81.87 |
| 4096 | 32,768 | −77.95 | −82.15 | −84.96 |
| 8192 | 65,536 | −77.95 | −82.23 | −86.50 |
| 16384 | 131,072 | −77.95 | −82.23 | −86.50 |

(measured at 1013.7 Hz FM index 2.5 ratio 3; plateau after 8192.) A table of
4096 (32 KiB per distinct wave) is the prototype default; 8192 is recommended
when low-frequency alias floor matters and memory allows.

**Oscillator throughput (1 s = 48,000 frames, one 375 Hz PD wave, local median)
[X]:** naive 4.46 ms (10.76 M samples/s), ADAA1-LUT4096 0.83 ms (58.21 M/s),
ADAA2-LUT4096 0.75 ms (64.09 M/s), 4× OS/63-tap 18.32 ms (2.62 M/s). ADAA-LUT
is faster than naive `sin` because it replaces transcendental evaluation with
table interpolation + arithmetic; OS4 is ~22× slower than ADAA2 and needs
~21.8 MB oversampling buffer for the full piece.

**Four-track Glass '78 style piece [X]:** `createGlass78Pattern` produces an
explicit 12-EDO, 120 BPM, 2-bar (8 beats, 192,000 frames = 4.0 s), 4-track,
44-event score (tracks: `glass_pulse_pd`, `glass_arp_fm`, `glass_bass_pd`,
`glass_bells_fm`) with integer sample frames (`startFrame`/`endFrame`) and
max polyphony 4 (verified by sweep-line; monophonic per track). Render results
(48 kHz, table 4096, attack 96 frames, release 128 frames):

| Render mode | Median | Realtime factor | Peak / RMS | Extra memory | Deterministic hash |
|---|---:|---:|---:|---:|---|
| naive | 71.05 ms | 56.3× | 0.6479 / 0.2001 | 0 | `7b1751c0afb0eca9` |
| ADAA1-LUT4096 | 12.13 ms | 329.8× | 0.6488 / 0.2000 | 131,072 B LUT (4 waves) | `d0b7410132a225d3` |
| ADAA2-LUT4096 | 10.38 ms | 385.5× | 0.6471 / 0.1999 | 131,072 B LUT (4 waves) | `d416c7546f71a12c` |
| 4× OS + 63-tap FIR | 305.18 ms | 13.1× | 0.6489 / 0.2001 | 21,846,176 B OS buffer + 504 B FIR | `24ecd612a9c6a352` |

WAV byte length 384,044 B (mono 16-bit 48 kHz), 0 clipped samples; WAVs
generated locally under gitignored `artifacts/*.wav`, **not auditioned**.
Two renders in the same process produced identical sample hashes for every
mode (deterministic); no interpreter/`eval` occurs in the render loop.

## M6-5. Code, memory and token costs [X]

Measured with `gpt-tokenizer@4.1.2` installed read-only in production
`node_modules` (default `countTokens`; not an inference bill):

- **Engine-only** (`voicing.mjs` + `synth.mjs` + `api.mjs`): **61,334 B**,
  **1,607 lines**, **17,564 tokens**.
- **Whole Round 6 prototype set counted** (`prototypes/*` incl. oracles,
  scenarios, tests, bench, example): **116,736 B**, **3,022 lines**,
  **34,743 tokens**.
- Runtime dependencies added: **0**. Production imports: **0**.
- Algorithmic voice leading memory: 20,064 B (keyboard/micro), 3,056 B (guitar).
  DSP memory: LUT 32,768 B per distinct wave at 4096 (65,536 B at 8192);
  oversampling is the memory outlier at ~21.8 MB for the 4 s piece.

## M6-6. Integration contract and failure modes (detail in `api/MUSIC_API_PROPOSAL.md`)

**[H]/[X]** The proposed friendly API hides both algorithms behind two small
record-in/record-out calls without new syntax: pure
`music.voice_lead_global(chords, voices, tuning, style)` for planning, and
offline host-granted `audio.render_wav(score)` for PCM/WAV rendering (never
inside an audio callback/interpreter loop). The tested JS façade
`createMusicResearchApi` returned `{ok:true, voiceCost:272, glassWavBytes:384044,
glassClipped:0}` in `artifacts/api_smoke.json`. Domain failures are explicit
codes, not silent fallbacks; no production implementation is claimed.

## M6-7. Honest limitations and negative results

- **No human audition / no subjective quality claim.** Spectral alias and
  deterministic render measurements are not a listening test; 4× oversampling
  measures cleaner than ADAA2 in our probe, while ADAA2 is ~22× cheaper and
  smaller in memory. Whether ADAA2 sounds better than naive on musical material
  needs human dogfood.
- **ADAA-LUT is not universally better than naive:** at table size 256 it was
  worse than naive (−56 vs −78 dB for the FM sweep), and at high-index FM 5 kHz
  it reduced only ~4–6 dB (ADAA1) / ~10 dB (ADAA2) while 4× OS reached ~−20 dB.
  Use table ≥4096 and consider 4× OS/hybrid for extreme brightness, or defer
  higher-order/oversampled ADAA combination.
- **Phase distortion + DC:** asymmetric `pd` break != 0.5 has nonzero mean
  (fixed by explicit mean removal); arithmetic for `pd` warp here is an
  original illustrative map, not a Casio CZ emulation. Non-integer FM ratios are
  refused (`NON_PERIODIC_FM_RATIO`) for one-cycle LUT; a 2D LUT would be needed
  for arbitrary ratios.
- **Voice-leading scope:** discrete step candidates only, no continuous
  orbifold/tuning-search, no leading-tone/counterpoint rules beyond parallel
  perfect intervals, weighted guitar ergonomics are simple (span, sum frets,
  position shift). Candidate cap can refuse large domains; DP is exact only
  over enumerated candidates and the transition budget. No performance
  optimization beyond straightforward loops yet; 28–38 ms at 120 candidates/chord
  in JS is fine for offline planning but not real-time.
- **Not prototyped this round:** Karplus–Strong/waveguide, PolyBLEP/minBLEP,
  true Casio CZ DSP emulation, microtonal intonation extraction, groove engine,
  production module/host changes. Sources from search snippets with failed PDF
  fetch are marked in `SOURCES.md`; novelty was not treated as evidence.
