# RECOMMENDATIONS — SIMON-MUSIC-006 (handoff to Lucy / Antigravity)

## R1. Adopt global bounded voice-leading as an optional pure API

Expose the tested constrained DP behind one friendly pure call (no new syntax,
no host effect): proposed `music.voice_lead_global(chords, voices, tuning,
style)` returning a record with `ok`, `cost`, `steps`, optional `frets`, and a
specific error code. Recommended properties:

- explicit `tuning` (`"12-edo" | "19-edo" | "31-edo"` or explicit
  `{name, octaveSteps}`), explicit voice identities/registers, optional
  per-voice `maxLeap`, optional parallel-perfect interval classes, spacing and
  guitar fretboard constraints;
- fail closed on `INVALID_TUNING`, `INVALID_VOICES`, `INVALID_CHORDS`,
  `CANDIDATE_LIMIT`, `TRANSITION_LIMIT`, `INFEASIBLE`, `EMPTY_CANDIDATE_SET`;
- keep the production `music.voice_lead` sorted-L1 helper unchanged for cheap
  per-transition calls; add the global constrained call additively.
- Keep limits explicit (≤6 voices, ≤32 chords, ≤2048 candidates/chord, ≤4M
  transitions) and report counters so resource accounting can map to
  `ResourceBudget`/fuel without pretending timing equals fuel.

**Why:** measured on fixed scenarios, the relaxed/global baseline violated
12/12/1 constraints while the constrained DP returned 0 violations and exact
oracle-optimal cost; 19-EDO works natively; guitar constraints run in ~1 ms.
**Caveat:** 28–38 ms per 5-chord keyboard/19-EDO progression at 120
candidates/chord in JS is offline-planning scale. Before production, consider
lazy transition generation or per-chord compatibility pruning; keep exactness
within the enumerated bounded domain.

## R2. Add an offline bandlimited oscillator/renderer; default to ADAA2-LUT with explicit table size

Recommend an optional host-granted offline render API (`audio.render_wav` or
equivalent) with explicit tuning and mode/policy. Findings from Round 6:

- **ADAA2-LUT** gave +11.0 dB mean alias reduction on 27 alias-prone probe
  cases, 10.4 ms for a 4 s four-track/44-event Glass '78 piece (385× realtime in
  Node), 131 KB LUT for 4 waves at table 4096, no oversampling buffer.
- **4× oversampling + 63-tap FIR** gave +23.4 dB mean improvement (cleaner by
  ~12 dB) but 305 ms (13× realtime) and ~21.8 MB buffer for the same piece.
- **Naive** sampling was 71 ms and 12–23 dB worse on alias-prone cases; low LUT
  sizes (256) were worse than naive, so **table ≥4096 recommended** (8192 if
  low-frequency floor matters; 32/64 KiB per distinct wave).
- Use the LUT approach for cheap offline retro synthesis (FM/phase distortion/
  arbitrary periodic phase waveform); keep 4× OS or a hybrid as a high-clean
  option for extreme brightness/high-index FM, and expose it as an explicit
  `mode` rather than silently switching.
- No interpreter/eval in the render loop; bounded events/duration/polyphony;
  note-on/off integer frame timing; deterministic; host owns grant + output
  artifact. Do not expose low-level LUT/ADAA knobs as required Simon code.

## R3. Keep the friendly API small; verify against committed fixtures

Use `api/MUSIC_API_PROPOSAL.md` and `prototypes/api.mjs` as the reference
contract. Port these checks as production or acceptance fixtures:

- Voice leading fixed costs/violations: keyboard constrained 130/viol0 vs
  relaxed 80/viol12; guitar 272/viol0 vs 188/viol1; 19-EDO 210/viol0 vs
  160/viol12; deterministic repeated solve; oracle 0 mismatches.
- Negative codes: `INVALID_TUNING`, `INVALID_VOICES`, `INVALID_CHORDS`,
  `EMPTY_CANDIDATE_SET`, `INFEASIBLE`, `CANDIDATE_LIMIT`/`TRANSITION_LIMIT`
  (bounded); synth `INVALID_WAVE`, `NON_PERIODIC_FM_RATIO`,
  `INVALID_FREQUENCY`, `INVALID_TIMING`, `POLYPHONY_LIMIT`, `DURATION_LIMIT`.
- Synthetic alias metric oracle agreement (<0.25 dB), ADAA ordering on seeded
  cases, Glass '78 pattern: 4 tracks, 44 events, 192,000 frames @48 kHz,
  max polyphony 4, 0 clipped samples, deterministic sample hash per mode,
  WAV 384,044 B.
- **Human dogfood still required** for musical/listening judgements: generated
  WAVs are committed only by recipe (gitignored), never auditioned by this
  agent; measured alias reduction is not a claim of subjective superiority.

## R4. Next research slice: carry Karplus–Strong/waveguide and hybrid anti-alias

Strongest deferred candidate is **extended Karplus–Strong/digital waveguide**
(Jaffe–Smith fractional delay/allpass tuning, pick position, damping) — it has
exceptional quality/compute for plucked strings and complements the phase
waveforms here. Recommended Round 7 bounded prototype: KS + fractional-delay
allpass + one-pole loss filter vs naive KS/linear interpolation, with tuning
error/decay/oracle + memory/time; keep original MIT-compatible code.

Also worth a bounded follow-up: ADAA2-LUT at 2× oversampling (or ADAA2 + short
FIR) to test whether it closes the gap to 4× OS at lower cost/memory; higher-
order/cubic LUT interpolation per DAFx 2024/2025.

## R5. Defer / avoid

- Defer microtonal intonation extraction (2025 preprint; audio corpus dependent)
  and groove/microtiming engine (Round 5 exact-tick accents already cover the
  pure side; tuplets need explicit PPQ/divisibility).
- Do not add envelope/gate/MIDI/DAW fields to the pure Score contract without a
  concrete host requirement; our renderer uses explicit event frames and simple
  attack/release only at render time.
- Do not copy FAUST/GPL/LGPL code or samples; FAUST is only an architectural
  seed for future compiled signal graphs. Keep all new code MIT-compatible.
- Do not claim production snapshot integration: f8140ae has modules but no
  `music.voice_lead_global` or DSP stdlib; this is a research proposal only.

## R6. Production integration contract summary

| Aspect | Voice-leading call | Render call |
|---|---|---|
| Authority/effects | Pure, deterministic, no host effect | Host capability, explicit offline grant; never in audio callback |
| Tuning | Required explicit tuning/step space | Required explicit tuning; step→Hz via explicit EDO |
| Bounds | 6 voices, 32 chords, 2048 candidates/chord, 4M transitions | 1k–384k sample rate, ≤30 s, ≤2048 events, polyphony ≤16 (default 4), table 64–65536 |
| Failure | Explicit result/error codes; no approximation | Explicit error codes; no silent fallback/oversampling |
| Output | JSON-safe record: steps/frets/cost/violations/stats | PCM/WAV bytes metadata + hash; bounded memory |
| Persistence | No files/host effects | Caller/host writes artifact; deterministic |

## R7. Acceptance mapping

| Commission requirement | Evidence in this round |
|---|---|
| Read last receipt, inspect production snapshot f8140 read-only and design branch | Prior Round 5 `RECEIPT.md` read; `git show`/`git grep` on f8140; GitHub raw design doc @6990a09; no production writes |
| Compare recent primary research (2023–2026/preprints/uncertainty) with 1960s–2000s historical work | `SOURCES.md` (Tymoczko 2006, Viterbi 1967, JS 1973/1983, Casio 1984, Parker 2016, DAFx 2023/2024/2025, ISMIR 2023, 2025 preprint; metadata/fetch uncertainty disclosed); `SHORTLIST.md` |
| Shortlist 5–8 strong mechanisms with domain, failure modes, licensing, integration, disposition | `SHORTLIST.md` 7 candidates + dispositions |
| Select 1–2 bounded original prototypes, one theory one DSP | `prototypes/voicing.mjs` and `prototypes/synth.mjs`; `api.mjs`; tests; benchmarks |
| Compare against simple and strong existing baselines | Greedy + relaxed global DP vs constrained DP; naive + 4× OS/FIR vs ADAA1/ADAA2 |
| Independent oracles, seeded reproducibility, timing/quality/memory/code+token costs | `voicing_oracle.mjs`, `synth_oracle.mjs`; 10 seeds/corpus; 10/10 tests; `artifacts/bench_report.json`; exact memory/token counts in FINDINGS/EXPERIMENTS |
| One friendly Simon API, no new syntax by default | `api/MUSIC_API_PROPOSAL.md`, `prototypes/api.mjs`, `artifacts/api_smoke.json`; pure/effect boundary explicit |
| Record negative results, limitations, recommendations | FINDINGS M6-7; R1–R7; EXPERIMENTS issues |
| Four-track bounded polyphony, note-on/off timing, spectral alias measurements, subjective audition separate | `createGlass78Pattern` 4 tracks/44 events/192k frames/polyphony4; alias dB tables; WAVs generated not auditioned |
| Commit/push research branch only, receipt with exact SHA and reproduction commands | Commit(s) on `research/music`; `RECEIPT.md`; prior rounds preserved |
