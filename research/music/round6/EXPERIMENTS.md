# EXPERIMENTS — SIMON-MUSIC-006 (Round 6)

Environment: Node v24.19.0, win32/x64, branch `research/music`, parent
`0887689e0d6e2c7268b1406cae82425c71c1b9ef` (reactivation check-in), prior
Round 5 tested code `e308ad7b…` / receipt `a6d7bbe`. No production edits,
merges, runtime dependencies, paid calls, or large downloads. All new files
under `research/music/round6/`; prior rounds untouched.

## Production snapshot inspection (read-only)

```powershell
git -C F:\Projects\simon show f8140aefcbdb75988b1be4dae252c891e129b612:src/stdlib/music.ts
git -C F:\Projects\simon show f8140aefcbdb75988b1be4dae252c891e129b612:src/repl/presentation.ts
git -C F:\Projects\simon show f8140aefcbdb75988b1be4dae252c891e129b612:docs/SIMON-LIBRARY-002-RECEIPT.md
git -C F:\Projects\simon grep -n "music.tone" f8140aefcbdb75988b1be4dae252c891e129b612 -- src/core src/repl docs/CREATIVE-CONSOLE-GUIDE.md
gh api "repos/matthewjameswatkins1978-cyber/simon/contents/docs/SIMON-FRONTIER-AND-FORGOTTEN-RESEARCH.md?ref=6990a09f9639117236f69eaf77ba16a952e705ba" -H "Accept: application/vnd.github.raw"
```

Observed: f8140ae has native module syntax (`LIBRARY-002`), 14 `std.music`
functions (fixed triad `scale_chord`, sorted-L1 `voice_lead`, explicit EDO
Hz/wrap helpers), 17 `std.pattern` functions, and console action
`console.play_tone`; no stdlib oscillator/DSP renderer. `musical_pattern`
presentation requires capability `music.tone`. No production file was written.

## Reproduction commands

```powershell
node --test research/music/round6/prototypes/round6.test.mjs
node research/music/round6/prototypes/example.mjs
node --expose-gc research/music/round6/prototypes/bench.mjs --write
```

Local timing varies by run; structural outputs/oracle results and generated
WAV hashes are deterministic for identical code/parameters.

## Test evidence [X]

`node --test research/music/round6/prototypes/round6.test.mjs`:
**10 pass / 0 fail, 0 skipped** (~1,316 ms observed).

(Unit alias differential uses 2048-point FFT; benchmark/example metrics use
8192-point FFT with the same 4-term Blackman-Harris window/mask.)

1. Fixed music-theory scenarios (`keyboard_12edo`, `guitar_12edo`,
   `microtonal_19edo`) match independent memoised oracle DP cost, independent
   validation ok, 0 violations, deterministic repeat.
2. Baselines: constrained violations 0; relaxed/greedy show violations
   (keyboard 12/4, guitar 1/1, 19-EDO 12/2); constrained cost ≥ relaxed.
3. Seeded corpora: 6 seeds × keyboard12/guitar12/micro19 exact vs oracle DP,
   validation ok, 19-EDO tuning explicit, guitar frets/spans valid.
4. Brute-force oracle differential on small keyboard and guitar cases: exact
   constrained cost equality; relaxed brute-force cost equality.
5. Music-theory failure codes: `INVALID_TUNING` (missing/unknown),
   `INVALID_VOICES` (>6), `INVALID_CHORDS` (>32), `EMPTY_CANDIDATE_SET`,
   `INFEASIBLE` (maxLeap 0 with disjoint pcs).
6. Synth oracle: naive samples equal independent wave formula (<1e-12);
   ADAA1-LUT samples equal independent LUT/ADAA oracle (<1e-12) for sine/pd/fm;
   ADAA2-LUT finite/RMS valid.
7. Seeded alias tests: for 4 cases, `adaa1 < naive`, `adaa2 < adaa1`,
   `oversample4 < adaa2`; alias metric matches independent direct-DFT oracle
   (<0.25 dB); signal stats match independent oracle.
8. Glass '78: 4 tracks, 44 events, 192,000 frames, explicit 12-EDO, monophonic
   per track, polyphony peak 4, deterministic sample repeat, 4 LUTs, peak<1,
   WAV header/byte length 384,044 B, 0 clipped, naive RMS close.
9. Synthesis failure/API: missing tuning in `renderEvents` →
   `INVALID_TUNING`; non-integer FM ratio → `NON_PERIODIC_FM_RATIO`; frequency
   at Nyquist → `INVALID_FREQUENCY`; 5 simultaneous voices with max 4 →
   `POLYPHONY_LIMIT`; friendly API oscillator at Hz/step matches direct render.

## Example evidence [X]

`example.mjs` writes deterministic JSON artifacts and gitignored WAVs:
`voicing_solutions.json`, `synth_alias_metrics.json`, `glass78_trace.json`,
`api_smoke.json`, `glass78_round6_naive.wav`, `glass78_round6_adaa2.wav`.
Observed summary:

```text
voice keyboard_12edo: constrained 130 (viol 0) | relaxed 80 (viol 12) | greedy 130 (viol 4) | oracle 130 match=true
voice guitar_12edo: constrained 272 (viol 0) | relaxed 188 (viol 1) | greedy 188 (viol 1) | oracle 272 match=true
voice microtonal_19edo: constrained 210 (viol 0) | relaxed 160 (viol 12) | greedy 250 (viol 2) | oracle 210 match=true
alias mean(adaa1_lut4096) = -38.94 dB on 27 alias-prone cases
alias mean(adaa2_lut4096) = -43.85 dB on 27 alias-prone cases
alias mean(oversample4_fir63) = -56.28 dB on 27 alias-prone cases
glass78: tracks=4 events=44 frames=192000 polyphony=4 peak=0.647 wav=384044 bytes
api smoke: {"voiceOk":true,"voiceCost":272,"glassOk":true,"glassWavBytes":384044,"glassClipped":0}
```

WAVs are generated locally only, gitignored, and were **not auditioned**; no
subjective quality claim is made.

## Benchmark evidence [X] (`artifacts/bench_report.json`, one observed run)

Voice leading (median ms):

| Scenario | Candidates/chord | Transitions | Constrained | Relaxed DP | Greedy |
|---|---|---:|---:|---:|---:|
| keyboard_12edo | 120,117,117,93,120 | 49,770 | 27.55 ms (cost 130, viol 0) | 28.09 ms (cost 80, viol 12) | 0.63 ms (cost 130, viol 4) |
| guitar_12edo | 14,12,12,29,14 | 1,052 | 1.05 ms (cost 272, viol 0) | 1.02 ms (cost 188, viol 1) | 0.23 ms (cost 188, viol 1) |
| microtonal_19edo | 120,117,117,93,120 | 49,770 | 33.16 ms (cost 210, viol 0) | 33.44 ms (cost 160, viol 12) | 0.77 ms (cost 250, viol 2) |

Seeded corpus (10 seeds each): keyboard12 median 37.64 ms/max 44.98 ms,
oracle mismatches 0, constraint violations 0, relaxed violations 120, mean cost
176 vs 104; guitar12 median 1.15 ms/max 1.77 ms, mismatches 0, constraint
violations 0, relaxed violations 13, mean cost 270 vs 249.9; micro19 median
38.27 ms/max 46.50 ms, mismatches 0, constraint violations 0, relaxed violations
108, mean cost 283 vs 184. Algorithmic memory keyboard/micro 20,064 B, guitar
3,056 B; observed heap delta after `global.gc()` for a probe solve ~7.17 MB
(noisy; not algorithmic requirement).

Synthesis alias means on 27 alias-prone cases (out of 40 probe cases):
naive −32.85 dB; ADAA1-LUT4096 −38.94 dB (+6.10); ADAA2-LUT4096 −43.85 dB
(+11.01); 4× oversampling/63-tap FIR −56.28 dB (+23.44). Table-size sweep at
1013.7 Hz FM index 2.5 ratio 3: K=256 ADAA1 −56.13 / ADAA2 −47.31 (worse than
naive −77.95); K=2048 −81.75/−81.87; K=4096 −82.15/−84.96; K=8192
−82.23/−86.50; K=16384 plateau. Oscillator 1 s @48 kHz: naive 4.46 ms, ADAA1
0.83 ms, ADAA2 0.75 ms, OS4 18.32 ms. Glass '78 4 s render: naive 71.05 ms
(56.3× realtime), ADAA1 12.13 ms (329.8×), ADAA2 10.38 ms (385.5×), OS4
305.18 ms (13.1×); LUT 131,072 B (4×4096×8), OS buffer 21,846,176 B, FIR 504 B;
peak 0.647–0.649, RMS 0.200; deterministic sample hashes per mode; 0 clipped;
WAV 384,044 B.

Code/token cost (gpt-tokenizer@4.1.2 read-only from production `node_modules`):
engine-only (`voicing.mjs` 25,735 B/669 lines/7,026 tokens + `synth.mjs`
30,833 B/807/9,467 + `api.mjs` 4,766 B/131/1,071) = **61,334 B, 1,607 lines,
17,564 tokens**. Whole counted prototype set (including oracles `voicing_oracle`
9,266 B/2,717 tokens, `synth_oracle` 5,302 B/1,814, scenarios 5,447 B/1,992,
tests 13,443 B/4,280, bench 14,165 B/4,121, example 7,779 B/2,255) = **116,736 B,
3,022 lines, 34,743 tokens**. No runtime dependencies; imports from production 0.

## Issues found and fixed (evidence tests/oracles have teeth)

1. **Oracle DP double-counted last-chord static cost.** A guitar scenario
   showed constrained cost 272 vs oracle 284; oracle validate of the solver
   result returned 272. Root cause: base case added final static cost while the
   incoming edge already included it. Fixed oracle base case to 0; all scenarios
   and seeded corpus then matched 0 mismatches.
2. **PD waveform DC offset.** Asymmetric phase-distortion break (e.g. 0.25) has
   exact mean `(4b-2)/π`, not zero; initial LUT detrending removed it while
   naive sampling did not. Fixed `waveValue` and oracle to subtract the explicit
   mean, making both DC-free and LUT closure exact.
3. **Alias metric divisor blind spot.** Frequencies equal to integer divisors
   of Nyquist (1500/3000 Hz at 48 kHz) fold aliases onto legitimate harmonic
   bins, producing false "alias-free" readings. Switched probe frequencies to
   non-Nyquist-divisor FFT bins (prominent at 357.4–4353.5 Hz).
4. **ADAA-LUT table error floor.** Small tables produced worse alias than naive
   at low frequencies; measured K sweep and set prototype default/benchmark to
   4096 (32 KiB/wave), with 8192 recommended where low-frequency floor matters.
5. **ADAA2 implementation check.** A second antiderivative needs zero-mean first
   antiderivative to be periodic; implemented mean-adjusted F1 → F2 LUT and
   verified periodic closures (<1e-9). ADAA2 reduces alias ~5 dB beyond ADAA1 at
   equal table size; not yet equal to 4× OS+FIR.
6. **Test failure on an "infeasible" scenario.** Original maxLeap 0 I–V case was
   actually feasible through common tones; changed to I–ii with disjoint pitch
   classes to genuinely trigger `INFEASIBLE` (fail closed).
7. **API tuning safety.** `createSynthApi.oscillator(stepOrHz)` heuristic was
   ambiguous (step 60 could be misread as 60 Hz); replaced with explicit
   `oscillatorAtHz` and `oscillatorAtStep`. Glass '78 API uses pattern's explicit
   12-EDO tuning rather than an unrelated API tuning.

## Known measurement limits

- No human listening/audition; all quality claims are spectral/algorithmic.
- Bench timings are local Windows Node v24 single process; observed values vary
  between runs. Voice-leading DP is unoptimized reference JS; heap delta noisy.
- Alias metric uses a window/harmonic mask; it measures non-harmonic residual
  power, not perceptual loudness or masking. Frequencies near Nyquist with very
  few harmonics are less informative than the alias-prone set.
- PDF fetch failed for some cited papers; only search-indexed snippets/abstracts
  were available for those (marked in `SOURCES.md`). No preprint or snippet was
  treated as proof of implementation quality.
