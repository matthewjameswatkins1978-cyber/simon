# RECEIPT — SIMON-MUSIC-006 (Round 6)

- **Tested code SHA:** `6c597ecfe0087ca932352c951ee869764aa83ebb` (this receipt is added in the following commit; no code changes between)
- **Branch:** `research/music` · **Parent:** reactivation check-in `0887689e0d6e2c7268b1406cae82425c71c1b9ef` (Rounds 1–5 preserved)
- **Packet:** SIMON-MUSIC-006 — *Frontier and Forgotten Musical Algorithms* (Matthew / Lucy)
- **Output:** `research/music/round6/` only; no production edits/merges/paid calls/large downloads/runtime dependencies.
- **Production inspected read-only:** snapshot `f8140aefcbdb75988b1be4dae252c891e129b612` (`std.music` 14 functions, `std.pattern` 17, native module syntax per `LIBRARY-002`, console `console.play_tone`, no stdlib DSP oscillator/renderer) and `design/simon-0.1-roadmap@6990a09:docs/SIMON-FRONTIER-AND-FORGOTTEN-RESEARCH.md` (GitHub raw read).
- **Status: COMPLETE** for the bounded research commission; no human audition or production integration is claimed.

## Commands and actual results

```powershell
node --test research/music/round6/prototypes/round6.test.mjs
node research/music/round6/prototypes/example.mjs
node --expose-gc research/music/round6/prototypes/bench.mjs --write
```

- Tests: **10 pass / 0 fail / 0 skipped** (~1.3–2.4 s observed on Node v24.19.0 win32/x64).
- Independent oracles: 3 fixed voice-leading scenarios + 30 seeded cases (10 each keyboard12/guitar12/micro19) + small brute-force keyboard/guitar cases → **0 constrained DP cost mismatches**, **0 constraint violations**, deterministic repeats. Synth waveforms/LUT/ADAA match independent oracle (<1e-12); alias metric matches independent direct-DFT oracle (<0.25 dB).
- **Music-theory prototype** (`global bounded constrained voice-leading DP`): fixed scenarios constrained cost/violations: keyboard12 **130/0** vs relaxed DP **80/12** vs greedy **130/4**; guitar12 **272/0** vs **188/1** vs **188/1**; 19-EDO **210/0** vs **160/12** vs **250/2**; oracle matches all. Seeded medians: keyboard 37.64 ms, guitar 1.15 ms, 19-EDO 38.27 ms; oracle mismatches 0, constraint violations 0; relaxed baseline violations 120/13/108. Explicit limits/errors tested: `INVALID_TUNING`, `INVALID_VOICES`, `INVALID_CHORDS`, `EMPTY_CANDIDATE_SET`, `INFEASIBLE`, plus bounded `CANDIDATE_LIMIT`/`TRANSITION_LIMIT`.
- **DSP prototype** (`ADAA-LUT`/`ADAA2-LUT` arbitrary-phase oscillator for PD/FM): on 27 alias-prone probe cases out of 40, mean alias-to-harmonic: naive **−32.85 dB**, ADAA1-LUT4096 **−38.94 dB (+6.10)**, ADAA2-LUT4096 **−43.85 dB (+11.01)**, 4× oversampling/63-tap FIR **−56.28 dB (+23.44)**. Table sweep exposes negative: K=256 ADAA worse than naive (−56/−47 vs −78 dB); plateau by K=4096/8192. 1 s oscillator median: naive 4.46 ms, ADAA1 0.83 ms, ADAA2 0.75 ms, OS4 18.32 ms.
- **Four-track Glass '78 audio**: 12-EDO, 120 BPM, 2 bars, 192,000 frames (4.0 s), 4 tracks/44 events, max polyphony 4, sample-accurate event frames. Full render median: naive **71.05 ms**, ADAA1 **12.13 ms**, ADAA2 **10.38 ms** (385.5× realtime), OS4 **305.18 ms**; LUT **131,072 B** for 4 waves @4096; oversampling buffer **21,846,176 B** + FIR 504 B; peak 0.647, RMS 0.200, 0 clipped; WAV 384,044 B; determinism true (sample hashes `7b1751c0…`, `d0b74101…`, `d416c754…`, `24ecd612…`). WAVs generated under gitignored `artifacts/*.wav` and **not auditioned**.
- **Code/token cost**: engine-only (`voicing.mjs`+`synth.mjs`+`api.mjs`) **61,334 B / 1,607 lines / 17,564 tokens**; whole counted prototype set **116,736 B / 3,022 lines / 34,743 tokens** (`gpt-tokenizer@4.1.2` read-only from production node_modules). Runtime dependencies added: 0; production imports: 0.
- **Friendly API proposal**: `api/MUSIC_API_PROPOSAL.md` (no new syntax; pure `music.voice_lead_global`, host-granted offline `audio.render_wav`, explicit error codes, bounded); tested JS façade `api.mjs` returned `{ok:true, voiceCost:272, glassWavBytes:384044, glassClipped:0}`.

## Committed artifacts (SHA-256)

- `artifacts/voicing_solutions.json` — `772DF3DFBA63DD79…`
- `artifacts/synth_alias_metrics.json` — `CF3D1455DC7C3DA2…`
- `artifacts/glass78_trace.json` — `A8AC117C9FECF62D…`
- `artifacts/bench_report.json` — `3F2089A0AAD0D54D…`
- `artifacts/api_smoke.json` — `E9792BAF5EF3314B…`
- `.gitignore` excludes `artifacts/*.wav`; no WAV committed.

## Honest limitations / negative results

- ADAA1/ADAA2-LUT are cheaper and smaller than 4× oversampling but ~12–17 dB worse on steep alias cases; small LUTs are worse than naive; non-integer FM ratios refused for one-cycle LUT; PD warp is an original illustrative phase map, not Casio CZ emulation; no human listening/subjective quality claim.
- Voice-leading DP is exact only over enumerated bounded candidates; discrete steps, simple guitar ergonomics, parallel perfect interval classes only; 28–38 ms per 5-chord keyboard/19-EDO solve in JS at ~49,770 transition checks is offline planning scale; candidate/transition caps fail closed.
- Sources with failed PDF fetch rely on indexed snippets/abstracts and are marked in `SOURCES.md`; 2025 guitar/intonal papers are preprints/uncertain and not treated as proof. FAUST (GPL/LGPL-family) consulted only as a seed; **no GPL/LGPL code copied**; all new code is MIT-compatible.
- No production modification/merge or live production implementation claim; no Karplus–Strong/waveguide prototype (deferred Round 7); no microtonal intonation extraction or groove engine prototype (deferred). No production snapshot build/dist was tested; it was inspected source-read-only.

## Handoff / notification

Check-in and completion routed to Lucy via Switchboard (`endpoint:lucy-chat`) and GitHub issue `matthewjameswatkins1978-cyber/simon#1`; full shortlist (7 candidates with domain/failure/licensing/integration/RECOMMEND/DEFER/REJECT) in `SHORTLIST.md`, findings in `FINDINGS.md`, experiments/commands in `EXPERIMENTS.md`, recommendations in `RECOMMENDATIONS.md`, sources in `SOURCES.md`.
