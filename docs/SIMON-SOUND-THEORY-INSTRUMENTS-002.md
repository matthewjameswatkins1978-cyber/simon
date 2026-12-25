# SIMON-SOUND-THEORY-INSTRUMENTS-002 — Receipt & Qualification

**Commission:** SIMON-SOUND-THEORY-INSTRUMENTS-002 (canonical issue #7)
**Owner:** Pi Sound (`baby/sound-001`)
**Authority:** Matthew Watkins · **Coordinator:** Lucy
**Baseline:** `553b6a7971` (`docs(baby-sound): FRONTIER-001 consolidated receipt`)
**Workspace:** `F:\Projects\simon-baby-sound`
**Runtime dependencies:** 0 (`package.json` has no `dependencies` field)

This receipt reports only checks actually run in this workspace on the implementation
described below. It is not a human listening test and makes no real-time claim.

---

## 1. Part One — Musical intelligence (`src/baby/sound/theory/`)

Pure, bounded, deterministic TypeScript (no `node:*`, `eval`, `Function`, or runtime
dependencies); exported through `src/baby/sound/index.ts` and the theory subpath index.
Every analysis result separates measured **facts** from labelled **interpretation**.

| Module | Delivered capability |
|---|---|
| `tunings.ts` | Pitch-class names/parsing (C=0), interval descriptions, 18 scales + 7 modes, scale quantization with signed deviation, explicit tunings (`12/19/31/24-EDO`, 5-limit just, Pythagorean), step↔cents↔Hz conversions, `midiToHzExpressive` with explicit cents offset. |
| `harmony.ts` | Chord vocabulary (triads, suspensions, sixth/seventh, ninth/eleventh/thirteenth, altered dominants, quartal/quintal/pandiatonic, cluster); symbol parser; exact and approximate chord identification with inversions and missing/added tones; diatonic seventh chords with Roman numerals/functions; cadence classification (authentic, plagal, deceptive, half, modal); secondary dominants, modal mixture, Neapolitan, augmented sixths, passing diminished, blues dominants, tritone substitution and dominant substitution list; Krumhansl–Kessler key estimation; progression analysis with sliding-window modulation and tonal ambiguity. |
| `melody.ts` | Intervals with motion class, contour normalization, range, stepwise/leap/repeat ratios, direction changes, contour shape label, phrase boundary candidates (rests, long notes, register breaks), transposition-invariant motif recurrence (including contour inversion), normalized interval edit-distance similarity. |
| `counterpoint.ts` | SATB ranges/voicing validation, deterministic voicing generation, two-chord voice-leading report (parallel/hidden fifths and octaves, overlap, crossing, spacing, leading tone, range, leaps, L1 cost), lowest-cost four-part voicing chooser, species 1 and 2 counterpoint validation and bounded deterministic generation. |
| `settheory.ts` | Normal form (minimal span, Forte left-packed tie-break, packed to 0), prime form (lexicographically smaller of normal/inversion), interval-class vector `[ic1..ic6]`, T/I/M/complement transforms, symmetry detection, Z-relation, subsets, curated Forte reference labels (identity is prime form + ICV). |
| `twelve-tone.ts` | Row parsing/validation (exact permutation of 0..11), P/I/R/RI transforms, all 48 forms, 12×12 serial matrix (convention aligned with Baby Maths: normalise P0 to start at 0, `M[r][c] = P0[c] − P0[r] mod 12`, rows P / columns I), matrix validation, row equivalence, hexachord invariants. |
| `rhythm.ts` | Metric strength, IOI statistics, pulse clarity, syncopation index, swing long/short ratio estimation with confidence, expressive-timing deviations, velocity statistics, swing application and quantization helpers. |
| `profiles.ts` | 13 explicit selectable style profiles (classical, baroque counterpoint, bebop, swing, gospel, soul, funk, blues, modal, quartal/pandiatonic, post-tonal, twelve-tone, pop/rock) with vocabulary, characteristic progressions, rules, analysis focus and example; vocabulary membership check; profile interpretation. |
| `capabilities.ts` | 10 searchable machine-readable `TheoryCapability` descriptors (`THEORY_CAPABILITIES`, `searchTheoryCapabilities`, `describeTheoryCapabilities`) with inputs, outputs, determinism, facts/interpretation boundary and examples. |
| `animation.ts` | Deterministic `baby.sound.animation_fold.v1` export for Graphics: per-event and per-bar fields, exact rational beat timing (`n/d`), motif recurrence, harmonic tension, root motion, contour slope, provenance SHA-256 digest; sections included only when caller supplies them. Schema at `schema/baby-sound-animation-fold.schema.json`. |

In-language discovery: `sound.theory_capability_count` and `sound.theory_search_count`
added to the existing `baby.sound` pure library (existing functions unchanged).

**Independent fixtures:** the tuning/prime-form/ICV/twelve-tone transformation and matrix
expectations in `tests/baby_sound_theory.test.ts` come from Baby Maths's verified convention
message and fixture vectors (C=0, Forte left-packed prime form; contested Forte/Rahn set
classes avoided in fixtures). Authorised supplied repo material (`velvetFunkScore`) is used
to verify set-class invariance under T/I and deterministic rhythm analysis. No protected
music was fetched and no original exhibit composition was generated.

---

## 2. Part Two — Instruments (`src/host/baby-sound-instruments.ts`)

Host-owned offline renderer (same purity rules; Float64Array output, no raw buffers through
the interpreter). Existing 48-preset bank and 12-bit sampler are untouched and preserved.

| Instrument | Model / controls |
|---|---|
| Acoustic piano | Inharmonic additive string partials (stretched `B`), velocity-dependent spectral roll and hammer-noise burst, octave-pair beating, sustain-pedal tail extension, release, staccato/tenuto/accent articulation, per-note tuning cents, bounded polyphony with deterministic voice stealing. |
| Tine electric piano | FM carrier/modulator tine body with velocity-scaled modulation and inharmonic bell attack, bark transient, chorus/vibrato, sustain/release, per-note tuning. |
| Reed electric piano | Odd-weighted reed partials with formant emphasis, bell attack, vibrato/chorus, sustain/release. |
| Drawbar / tonewheel organ | 9 drawbars (`16'`–`1'` harmonic ratios), soft saturation, key click, percussion harmonic with decay, scanner vibrato/chorus, fast release, explicit drawbar controls; velocity is tracked but level is drawbar-controlled. |
| Digital synthesis drum kit | Deterministic one-shots for kick, snare, closed/open hat, clap, toms, rim, crash, ride, shaker with velocity/brightness scaling, pitch envelopes and hat/cymbal choke groups. |
| Sampled acoustic drum kit | Validates and compiles authorised user-supplied libraries (velocity layers, round-robin entries, choke groups, sample-rate/frame bounds, non-finite rejection); deterministic layer/round-robin selection; native-pitch one-shot playback; choke-group voice truncation with short fade; explicit tuning cents. |

Every render returns sample peak/RMS/clipped count, tuning report, voice accounting
(triggered/stolen/choked/released/active-at-end/max polyphony) and deterministic SHA-256 digest.
Instrument definitions (`INSTRUMENT_DEFINITIONS`) declare controls, expression and model type.

Observed evidence (new tests): deterministic digests across repeated renders; zero clipping
for all tested keyed/drum instruments; velocity increases piano level and spectral brightness;
+50-cent global tuning matches per-note tuning and measured zero-crossing frequency ratio
within 1% (organ 8' drawbar); sustain pedal materially extends tail; tenuto holds longer than
staccato; bounded-polyphony steals and cleans up to `activeVoicesAtEnd = 0`; every synthesized
drum voice produces a distinct non-zero signature; open hat is choked; sampled library
velocity layers, round-robin, choke groups, validation refusals and voice cleanup all verified;
playing test over an original multi-voice phrase renders cleanly on piano, tine, reed and organ.

---

## 3. Part Three — Audio intelligence (`src/host/baby-sound-audio-intel.ts`)

- **FRONTIER-001 preserved:** `baby-sound-separation.ts` (HPSS) and `baby-sound-stretch.ts`
  (WSOLA) plus sampler OLA path were not modified; regression assertion keeps them importable
  and functional (WSOLA factor-1 identity still exact within 1e-6).
- **Optional host adapter registry** (`createAudioIntelRegistry`) provides an explicit,
  bounded, host-owned integration point; no heavyweight processor is imported by core.
- **Integration matrix** (`AUDIO_INTEL_INTEGRATIONS`) records decisions and boundaries:
  - Signalsmith Stretch — MIT, optional host adapter (WASM external, not bundled).
  - FluCoMa core — BSD-3-Clause, optional host batch adapter.
  - Beat This! — MIT code, weights to verify, prototype/local only.
  - Basic Pitch — Apache-2.0 incl. weights, optional offline adapter (not bundled).
  - Source-separation research (Demucs/StemgenRT/BS-RoFormer) — mixed/no redistribution
    of weights; local research only; in-house HPSS remains shipped.
- **In-house zero-dependency baselines:** deterministic IOI-based tempo estimation from
  onsets, onset+beat-grid analysis over the existing transient detector, and a normalized
  autocorrelation monophonic pitch tracker with explicit polyphonic limitation.

---

## 4. Coordination (Pi Intercom)

- **Graphics** (`simon-research-graphics`): established that the existing `eventsForGraphicsFold`
  and analysis exports are available; agreed the `baby.sound.animation_fold.v1` schema with
  per-event + per-bar fields, rational beat values, duration/phrase/contour and caller-owned
  sections only; schema file added at `schema/baby-sound-animation-fold.schema.json`.
- **Maths** (`simon-research-mathematics`): agreed ownership boundary — Sound owns theory,
  Maths provides independent conventions/fixtures; adopted C=0, Forte left-packed prime form,
  and the normalised serial matrix convention; encoded Maths's fixture vectors in Sound tests.
- **Connect** (`simon-baby-connect`): sent proposed timing/expressive control contract
  (rational quarter-beat timing, 16-bit velocity, 32-bit CC, per-note bend/microtonal cents,
  note-on/off/sustain/bend/expression surface). Connect's detailed contract answer was not
  fully received in this session; instrument model uses the shared `TimeBase`/`beatsToSeconds`
  semantics and pure rational timing, and no competing clock was added.

---

## 5. Verification actually run

| Check | Result |
|---|---|
| `npm test` | **398/398 pass, 0 fail** (`duration_ms ≈ 8224`), including **33 new tests** in `tests/baby_sound_theory.test.ts` (17), `tests/baby_sound_instruments.test.ts` (11), `tests/baby_sound_audio_intel.test.ts` (5). Baseline before work was 365/365. |
| `npm run bench` | completed; core meaningful LOC **9,806**, host **4,697**; `audioRenderTooling` gzip **8,009 B**, `musicVoicingTooling` gzip **10,128 B**; full reference `describe()` **1,447 o200k / 1,433 cl100k** tokens; runtime dependencies **0**. |
| Determinism | repeated theory analyses and instrument renders produce deep-equal results / identical SHA-256 digests; animation fold digest repeats exactly. |
| Resource bounds | explicit limits in theory (`THEORY_LIMITS`, per-module caps), instruments (`INSTRUMENT_LIMITS`, max 30 s, 2048 events, 32 voices, library frame/layer bounds), audio intel (30 s, frame/onset/adapter caps); bounded failures tested. |
| Purity | new `src/baby/**` and `src/host/**` files import no `node:*` and use no `eval`/`Function`; zero runtime dependencies. |

Reproduction:

```powershell
cd F:\Projects\simon-baby-sound
npm test
npm run bench
```

---

## 6. Honest limitations

- Instrument models are **offline physical/synthesis approximations**, not sampled or
  human-auditioned instruments. No subjective sound-quality acceptance is claimed; only
  objective signal, control, tuning and voice-cleanup properties were measured.
- No real-time path, latency promise, or hardware MIDI I/O is added.
- The sampled drum kit requires an authorised user-supplied library; no protected sample
  library was fetched or bundled, and test samples are synthetically generated in tests.
- Forte numbers in set theory are curated reference labels only; the canonical identity is
  prime form + interval-class vector. Contested Forte/Rahn classes are documented by convention.
- Key estimates, cadence interpretations, style profiles, contour labels and tension curves
  are interpretive labels; measured facts are reported separately.
- The in-house pitch tracker is monophonic only; polyphonic transcription remains the optional
  Basic Pitch adapter path (not bundled). Tempo estimation has usual tempo-octave ambiguity
  and exposes ranked candidates.
- Heavyweight integrations (Signalsmith, FluCoMa, Beat This!, Basic Pitch, neural source
  separation) are reported and given a host-owned adapter registry, but no external WASM,
  model weights, or paid services were installed in this slice.
- Bass, strings, mallets, pads and lead instruments were intentionally deferred until the
  five principal instruments are qualified further.
- Connect's full contract response was not received; the expressive surface may need a
  follow-up alignment once Connect's transport contract is confirmed.
