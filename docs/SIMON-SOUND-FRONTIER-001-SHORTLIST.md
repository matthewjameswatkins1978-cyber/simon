# SIMON-SOUND-FRONTIER-001 — Capability Audit and Shortlist

Commission: SIMON-SOUND-FRONTIER-001 · Owner: Pi Sound · Branch: `baby/sound-001`
Status: **Shortlist deliverable (§11 gate 1)** — prototypes and studies follow after selection.
All license findings verified against primary sources (repo LICENSE files, upstream license pages,
maintainer statements) on 23 December 2026. Weight licenses are tracked separately from code
licenses throughout, per the commission's licensing note.

---

## 1. Existing capability audit (what we already have)

All of the following are implemented, pure TypeScript, zero runtime dependencies,
browser+Node safe, and covered by deterministic `node --test` suites.

| Area | Location | State |
|---|---|---|
| Synth presets + semantic controls | `src/baby/sound/presets.ts`, `contracts.ts` | Tested (`baby_sound_pocket`, `stageb`) |
| Offline synthesis engine | `src/host/audio-synth.ts` — ADAA2 LUT oscillator, FM, radix-2 FFT, PCM16 WAV, tuning normalisation | Explicitly **not** realtime-qualified; AbortSignal-bounded offline |
| Host renderer | `src/host/baby-sound-render.ts` — `audio.render_wav` capability; samples + WAV + sha256 + peak/rms/clipped | Tested |
| 12-bit sampler | `src/host/baby-sound-sampler.ts` | Tested |
| OLA time stretch | `src/host/baby-sound-sampler.ts` `timeStretchSamples` (factor 0.25–4) + `warpToTempo` (20–300 BPM), self-described *texture-grade, not transient-perfect* | Tested — **preserve as creative fast/texture mode** |
| Granular cloud + stutter | `src/host/baby-sound-sampler.ts` (Stage B continuation) | Tested |
| Transient analysis | `src/host/baby-sound-transients.ts` | Tested (`baby_sound_transients`) |
| Groovebox + arrangements | `src/baby/sound/groovebox.ts`, `composition.ts` | Tested |
| Expressive event model | `src/baby/sound/expressive.ts` (MIDI2-001 §3A) — 16-bit velocity, 32-bit CC, per-note bend, microtonal cents, 32 articulations, rational time | Tested |
| UMP codec | `src/host/baby-sound-midi2.ts` — MIDI 2.0 Channel Voice encode/decode, MIDI 1.0 fallback decode, honest `losses[]` conversion reporting | Golden vectors + round-trip tested |
| MCF (MIDI Clip File) | `src/baby/sound/mcf.ts` — RIFF "RMID", format 2, VLQ deltas | Round-trip tested |
| Expressive Machine demo | `src/baby/sound/expressive-machine.ts` — 19-EDO microtonal chords, microtonal lead, groove push | Tested |
| Artificial Ears | `src/baby/sound/ears.ts` + rendered-audio analysis in the render path (MIDI2-001 §4 expression analysis) | Tested (`ears`, `ears_seam`) |
| Microtonal tuning | Cents offsets in the event model; 12/19/31-EDO degree roundtrips in `pattern_stdlib` | Tested |
| Shared time contracts | `src/baby/shared/contracts.ts` TimeBase (8k–96 kHz), `beatsToSeconds`; `std.time.to_ticks` (rational, ppq) | Tested |
| Maths spectrum/control contracts | Baby Maths side (`src/baby/shared/`) | Step 0 tested |

**Not present (open seams):** live/realtime audio path, shared transport clock owner,
MPE zone semantics on top of UMP groups/channels, SMF Type 0/1 export (listed *Missing (build)*
in `docs/baby/REUSE_AND_OWNERSHIP.md`), any hardware MIDI I/O. Nothing in Sound claims real
time; no path is simulated-as-live.

**Preservation commitment:** the OLA stretch, 12-bit sampler character, and granular cloud stay
as explicit texture/fast creative modes. New higher-quality stretch complements them; it does not
replace them.

Previous music research reviewed: `F:\Projects\simon-research-music` (Maths R6 synthesis ports
already landed in `audio-synth.ts`; CORDIC explicitly rejected there — 300× slower than `Math.sin`).

---

## 2. Shortlist (§11 format)

Licenses verified against primary sources. "Weights" = trained model checkpoints, judged
separately from code.

| # | Candidate | Existing overlap | Creative benefit | Technical suitability | Code license | Weights license | Resources | Recommendation |
|---|---|---|---|---|---|---|---|---|
| 1 | **Signalsmith Stretch** (C++ + official WASM/AudioWorklet web release) | Replaces nothing — OLA stays as texture mode | Natural/transparent polyphonic stretch + pitch shift; formant control; extreme-stretch character; the Elastic Time study needs it | MIT; maintained; official Web release on npm (`signalsmith-stretch`); polyphonic, phase-locked, transient-preserving | **MIT** | n/a (no weights) | WASM ~few hundred KB; realtime-capable in AudioWorklet | **ADOPT** (Priority A) |
| 2 | **FluCoMa core** (analysis, segmentation, dataset/descriptor machinery) | Extends transients + Ears; no corpus layer exists today | The Instrument That Remembers study; descriptor-driven corpus navigation; non-neural decomposition primitives (HPSS-style, NMF-adjacent, sinusoidal) | BSD-3-Clause; C++ core with CLI/Rust/Python bindings; batch/offline analysis model | **BSD-3-Clause** | n/a | Offline batch analysis; CLI usable without interpreter coupling | **ADOPT** (Priorities A/B: non-neural separation + corpus) |
| 3 | **Basic Pitch** (Spotify) | Ears does spectrum/loudness analysis; no transcription | Audio→notes; expressive guitar/bass input driving Sound/Graphics/Connect | Apache-2.0 **including weights**; lightweight (~17 MB CoreML/ONNX class); browser-WASM proven | **Apache-2.0** | **Apache-2.0 (commercially cleared)** | CPU-friendly, seconds-not-minutes per clip | **PROTOTYPE** (Priority B) — offline transcription first; live tracking explicitly not promised until tested |
| 4 | **Demucs v4/v4.1** | None (first separator) | Study One unmixing machine | MIT **code**; hybrid Transformer separator | MIT | **Unclear** — maintainer states "the license of the weights is not clear"; MUSDB18-HQ training restricts redistribution; six-stem model likely CC BY-NC (FAIR lineage) | Heavy: ~80 MB+ models, seconds of context, CPU-minutes per minute of audio | **PROTOTYPE — local research only, never bundled**; zero redistribution of weights |
| 5 | **StemgenRT** | None | Live stem separation for performance | MIT **software**; claims 128-sample block @ 44.1 kHz = 2.9 ms one-call latency (HS-TasNet recurrent, v0.6.1 lineage) | MIT | **CC BY-NC-SA 4.0 (Balanced weights) — non-commercial, share-alike** | Apple Silicon AU/VST3 first; Windows experimental | **PROTOTYPE — verify claims independently, research-only**; non-commercial weights bar SIMON distribution |
| 6 | **BS-RoFormer** | None | Possibly highest-quality stems | lucidrains code MIT; community checkpoints rehosted **without stated license or provenance** | MIT (code) | **Unlicensed / no provenance** | Very heavy (Transformer) | **DEFER** — weight licensing unresolved |
| 7 | **HS-Tasnet / demucs-onnx (HRSadeghi)** | None | Alternative separators | Unverified pointers; onnx rehost licenses unverified | Unverified | Unverified | — | **DEFER** pending license inspection |
| 8 | **Rubber Band** | Alternative to #1 | The reference-quality stretcher | Excellent, but **GPLv2+** with paid commercial licence | GPL | n/a | — | **REJECT for bundling** (MIT-incompatible core); acceptable only as external comparison baseline |
| 9 | **SoundTouch** | Same slot as #8 | WSOLA reference | LGPL 2.1 | LGPL | n/a | — | **REJECT for bundling**; optional external baseline at most |
| 10 | **Neural Amp Modeler (NAM)** | None | Amp/nonlinear modelling | MIT code; Python training (out of scope); community *standard* models MIT but individual user-captured models vary | MIT | Per-model — must check each | Small runtime nets feasible via RTNeural/NeuralAudio | **PROTOTYPE (Priority C)** — inference only, no training |
| 11 | **RTNeural** | None | Small embedded neural inference engine | BSD-3-Clause, C++, header-friendly, no big deps | BSD-3-Clause | n/a | Tiny; realtime-capable | **ADOPT** (only if/when a neural DSP prototype justifies it) |
| 12 | **NeuralAudio** (mikeoliphant) | Same slot as #11 | NAM model runtime | MIT; .NET + native | MIT | n/a | — | **PROTOTYPE** alternative to #11 |
| 13 | **RNNoise** (xiph) | None | Noise suppression | BSD-3 code; GRU ~88k weights, 10 ms frames, ~40 MFLOPS, proven on Raspberry Pi | BSD-3-Clause | **Weights license formally unresolved** (open issue #284, unanswered) | Tiny (88k weights) | **PROTOTYPE** — but do not redistribute weights until upstream answers #284; retraining or weight-derivation is the fallback |
| 14 | **Non-neural separation in-house** (HPSS, sinusoidal tracking + residual, transient/residual split, NMF, spectral masking, stereo localisation) | Transients + Ears + FFT already exist | Full creative parameter control, tiny footprint, no license exposure | Buildable on existing radix-2 FFT + transients; FluCoMa as reference | n/a (clean-room MIT) | n/a | Pure TS feasible offline; bounded buffers | **ADOPT** (Study One non-neural component) |

---

## 3. Proposed selection (small number of strongest candidates)

1. **Signalsmith Stretch** → Elastic Time study + quality stretch mode beside the preserved OLA mode. *(ADOPT)*
2. **FluCoMa** + **in-house non-neural decomposition** → Unmixing Machine study (non-neural half) + corpus foundations. *(ADOPT)*
3. **Demucs** (local, weights never redistributed) → Unmixing Machine study (neural half), with a license-red-flag listening/comparison role vs #2. *(PROTOTYPE, research-only)*
4. **Basic Pitch** → audio-to-notes prototype feeding the expressive event model (Sound's own `expressive.ts` representation — one representation, no fork). *(PROTOTYPE)*
5. StemgenRT — independent claim verification only (measure its real latency and CPU on available hardware; publish numbers); distribution blocked by CC BY-NC-SA weights. *(VERIFY, then decide)*

Deliberately out: Rubber Band / SoundTouch bundling, BS-RoFormer weights, unlicensed ONNX rehosts.

## 4. Architectural notes (binding, from §10)

- Heavy DSP (WASM/native) stays outside the SIMON interpreter: host components with explicit
  capability contracts, mirroring `audio.render_wav` (host-granted, bounded, AbortSignal, honest
  limits).
- Offline inference in bounded worker jobs; buffered processing is never labelled real time.
  Expose measured latency per capability.
- Every adopted dependency pinned to an exact revision with license attribution recorded here.
- No new syntax; no new runtime `dependencies` field in `package.json` (core invariant #1).
- Model weights never enter the SIMON repository or distribution unless license-cleared.

## 5. Open questions

- StemgenRT latency claims: verify 2.9 ms/block claim independently on our hardware before any
  performance promise (commission requirement).
- RNNoise weights: watch upstream issue #284; fallback is retraining from published code or
  skipping suppression.
- Shared clock contract with Pi Connect: Connect owns wall-clock/live transport; Sound owns
  beat↔second↔tick conversion as pure functions (already proposed to Connect via Intercom).
- Basic Pitch live tracking: explicitly out of promise scope until onsets + latency measured.
