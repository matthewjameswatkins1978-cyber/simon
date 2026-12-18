# SIMON-BABY-SOUND-001 — Simon Baby Sound (Stage B Implementation Packet)

- **PACKET ID:** `SIMON-BABY-SOUND-001`
- **OWNER:** Existing Music research agent
- **PARENT / BASE:** `creative/baby-collection` (after Antigravity Step 0 lands `src/cartridge/` + `src/baby/shared/contracts.ts`)
- **TARGET BRANCH:** `baby/sound-001` (dedicated worktree)
- **AUTHORITATIVE REFERENCES:** [`docs/SIMON-BABY-001.md`](../../SIMON-BABY-001.md), [`docs/baby/ARCHITECTURE.md`](../ARCHITECTURE.md), [`docs/baby/REUSE_AND_OWNERSHIP.md`](../REUSE_AND_OWNERSHIP.md), `research/music/round6/` (`6c597ec`), `src/stdlib/music.ts`, `src/stdlib/music-voicing.ts`, `src/stdlib/pattern.ts`, `src/host/audio-synth.ts`, `src/host/audio-capabilities.ts`

## OBJECTIVE

Build **Simon Baby Sound** (`baby.sound`), a compact, AI-first, human-friendly groovebox, synthesiser, 12-bit sampler, and musical composition façade over Simon's existing music, pattern, voicing, and offline WAV synthesis primitives.

## SCOPE

- **Pure Groovebox & Composition Façade** (`src/baby/sound/`):
  - Reuse `STD_MUSIC`, `STD_MUSIC_VOICING` (unchanged), and `STD_PATTERN` as the underlying harmonic/pattern spine.
  - Provide a Roland-inspired step sequencer model (`<= 64` steps, tracks, subdivisions, per-step accent/velocity, swing, microtiming, ratchets, probability, parameter locks, independent track lengths/polyrhythm, choke groups, pattern chaining).
  - Expose 6 semantic controls (`brightness`, `body`, `attack`, `decay`, `movement`, `space`) mapped deterministically to synthesis parameters, alongside exact parameter controls with units and ranges.
  - Support MIDI export (bounded SMF Type 0/1 byte encoder) using `std.time.to_ticks`.
- **Host Synthesis & 12-Bit Sampler** (`src/host/baby-sound-*`):
  - Extend offline `audio.render_wav` / `audio-synth.ts` with a shared VA/FM/noise/filter/envelope/LFO voice engine supporting **12 curated factory recipes** (2 bass, 2 lead, 2 keys, 1 pad, 1 plucked, 4 drums). Acoustic approximations must not be labelled as realistic instruments.
  - Implement a minimal **12-bit multivoice sampler** (up to 8 simultaneous voices, 8–48 kHz sample rate, host-owned mono sample slots, 12-bit source quantisation with float mixing, pitch/rate, reverse, loop, start/end, basic transient/even slicing, explicit memory/duration/polyphony bounds; zero raw sample arrays through the Simon interpreter).
- **Artificial Ears (`AnalysisReport`)**:
  - Structural analysis (note density, rhythmic evenness/syncopation, pitch range, harmonic tension / voicing cost, choke conflicts).
  - Rendered audio analysis (peak, RMS, crest factor, LUFS-approx, spectral centroid/rolloff, ZCR/roughness proxy, transient density, stereo correlation, clipped samples) with explicit uncertainty caveats.

## AUTHORITY & WRITE BOUNDARIES

- **Exclusive write paths:** `src/baby/sound/*`, `src/host/baby-sound-*`, `tests/baby_sound*.test.ts`, `examples/baby/sound/*`.
- **Forbidden:** Do not edit `src/core/`, `src/stdlib/music-voicing.ts`, `src/baby/shared/`, `package.json`, or other frameworks' directories. Request shared-contract changes via GitHub issue `#4`.

## SHARED INTERFACE OBLIGATIONS

- Conform to `CreativeComponentContract`, `PortSpec`, `SemanticControlMapping`, `Timebase`, `ModulationRoute`, and `AnalysisReport` in `docs/baby/ARCHITECTURE.md`.
- Register local contracts via an exported `BabyFrameworkContribution` (`pureLibraries`, optional `capabilities`, `overlays`, `docs`, `examples`) conforming to `src/baby/shared/contracts.ts`; Antigravity exclusively wires central `src/library/` registration and `package.json` exports.
- Expose `audio_ref` handles (`{ kind: "handle", domain: "audio", id, sampleRate, channels, frames }`) rather than passing sample arrays through Simon.
- Never execute the Simon interpreter inside audio callbacks; offline rendering only.

## DEPENDENCIES

- `std.music`, `std.music_voicing`, `std.pattern`, `std.time`, `src/host/audio-synth.ts`.
- Consumes `baby.maths` / `baby.connect` signals via `PortSpec` (`control`, `event`, `trigger`) when patched; works standalone without them.

## MINIMUM USEFUL FIRST IMPLEMENTATION

A standalone groovebox composition + render pipeline that can:
1. Build a 4-bar polyrhythmic drum + bass + harmony piece (using `std.music_voicing`) plus one 12-bit sampler drum/loop slice.
2. Accept modulation on `brightness` / `decay` from a `control` input port.
3. Render deterministically to WAV and MIDI under `HostGrants`, and emit an Artificial Ears `AnalysisReport`.

## DEMONSTRATION & ACCEPTANCE

- Unit & integration tests (`tests/baby_sound*.test.ts`) verifying: deterministic SHA-256 WAV/MIDI replay, 12-bit sampler bounds & polyphony limits, negative/refusal paths (invalid tuning, out-of-range params, memory/duration limits, unauthorized render), and Layer C `ExecutableExample` checks.
- Browser + Node purity (zero `node:*`, `eval`, `Function`), zero runtime dependencies.
- Evidence reported with exact observed `npm test` and `simon doctor` outputs; human audition by Matthew for Stage B acceptance.

## EXPLICITLY DEFERRED (Stage C)

- Remaining 36 of the 48 factory recipes.
- Independent pitch/time warp, granular stretch/freeze/stutter, and formant shift.
- FLAC export, live AudioWorklet callbacks, and reference-audio matching.

## CONSTRAINTS

- Clean-room MIT code only; **no** TidalCycles (GPL-3.0), Strudel (AGPL-3.0), or FAUST (GPL/LGPL) code.
- Preserve `CREATIVE-002B` acceptance and existing `audio.render_wav` tests unchanged.

## ATTENTION

Escalate on GitHub issue `#4` if `PortSpec` / `Timebase` lacks a required musical unit or if host WAV/sampler memory bounds conflict with Stage B demo requirements.

## COLLABORATION

Per [`docs/baby/REUSE_AND_OWNERSHIP.md`](../REUSE_AND_OWNERSHIP.md) §2.1, collaborate directly and economically with peers (Switchboard if operational, GitHub issue `#4` for durable record) while respecting write boundaries:
- **Maths ↔ Sound:** oscillators, modulation, and DSP.
- **Sound ↔ Graphics:** audiovisual expression and timing triggers.
- **Connect ↔ Sound:** `PortSpec`, adapters, and patchbay interoperability.
