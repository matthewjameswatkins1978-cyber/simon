# Simon Baby Sound (`baby.sound`) — Stage C surface

Owned by Pi Music (`baby/sound-001`). Antigravity owns central registration in
`src/library/` and `package.json` exports; this directory exports the local
contribution (`BABY_SOUND_CONTRIBUTION`) and host modules are in
`src/host/baby-sound-*.ts`.

## Modules

| File | Role |
|---|---|
| `presets.ts` | 48-preset factory bank (5 bass, 5 lead, 5 keys, 5 pads, 4 plucked, 4 orchestral approximations, 12 drums, 4 effects, 4 experimental), 6 semantic controls, `resolvePresetParams`, `modulateSemantics` |
| `groovebox.ts` | Pure pattern model (≤64 steps/track, polyrhythm, swing, rational microtiming, ratchets, seeded probability, choke groups), groove templates, arrangement (`chainSections`, `makeFillBar`, `varyTrack`), structural Artificial Ears, bounded SMF MIDI |
| `composition.ts` | Four-bar demo via unchanged `solveGlobalVoicing`; chained A–B–fill–A arrangement demo |
| `sound002.ts` | Velvet Funk: 9-bar jazz-funk arrangement (ii–V–I–VI, motif development, breakdown) |
| `tapebreak.ts` | Tape Break: sampler-led breakbeat reslicing + deterministic break synthesis |
| `glassfield.ts` | Glass Field: 19-EDO ambient self-sampling piece |
| `ears.ts` | Spectrum-summary seam: consumes Maths `spectrum-analysis.v1` structurally, carrier/envelope/honesty judgements |
| `contracts.ts` | `CreativeComponentContract` overlays (groovebox, synth voice, sampler, artificial ears) |
| `theory/*.ts` | Music-theory and analysis engine (THEORY-INSTRUMENTS-002): tunings/scales, melody/motifs, functional+chromatic+jazz+quartal harmony, voice-leading/counterpoint, pitch-class sets, twelve-tone rows/matrix, rhythm/swing/groove, explicit style profiles, searchable capability registry, deterministic `animation_fold.v1` export |
| `index.ts` | `baby.sound` pure Simon library + `BabyFrameworkContribution` (includes `sound.theory_capability_count` / `sound.theory_search_count` and theory re-exports) |

Host: `src/host/baby-sound-render.ts` (grant-gated offline ADAA2-LUT renderer
reusing unchanged `audio-synth.ts`; deterministic headroom normalization;
rendered Artificial Ears incl. band balance, pocket) and
`src/host/baby-sound-sampler.ts` (host-owned 12-bit multivoice sampler,
simultaneous-voice polyphony; pitch/reverse/loop/slice; OLA time-stretch,
tempo warp, granular cloud, stutter, linear/hold interpolation character).
`samples` cross the host boundary only; `src/host/baby-sound-transients.ts`
holds time-domain onset detection + transient-anchored slicing.

Host additions (SIMON-SOUND-THEORY-INSTRUMENTS-002):

- `src/host/baby-sound-instruments.ts` — offline playable instruments: acoustic piano,
  tine/reed electric pianos, drawbar/tonewheel organ, synthesis drum kit, sampled drum kit
  for authorised user-supplied libraries (velocity layers, round-robin, choke groups),
  with velocity/sustain/articulation/tuning/polyphony controls and voice cleanup accounting.
- `src/host/baby-sound-audio-intel.ts` — optional host-owned audio-intelligence adapter
  registry, next-integration decision matrix (Signalsmith/FluCoMa/Beat This!/Basic Pitch/
  source separation), and in-house tempo/beat + monophonic pitch baselines.
- `schema/baby-sound-animation-fold.schema.json` — Graphics fold contract schema.
- `src/host/baby-sound-effects.ts` — audited MIT DSP effects (DaisySP SVF/delay/chorus/phaser, Dattorro reverb, mda dynamics/Leslie, Airwindows tape), typed stereo block contract (prepare/process/reset/parameter/bypass/dry-wet, latency/tail/state budget) and standalone effects rack (instrument inserts, pre/post, sends, parallel branches, master).
- `src/host/baby-sound-oscillators.ts` — three-slot oscillator bank (Plaits-inspired band-limited analogue, FM/PM, wavetable/user-table, deterministic noise) with dual main/aux stereo paths and phase offsets.
- `src/host/baby-sound-granular.ts` — Clouds-inspired granular capture buffer/freeze processor with deterministic seed and overlap-add grains.
- `src/host/baby-sound-dsp.ts` — unified re-export surface for the above; attribution in `THIRD_PARTY_NOTICES.md`.

Realtime / AudioWorklet layer (SIMON-SOUND-REALTIME-003):

- `src/host/baby-sound-realtime-events.ts` — Connect-aligned timestamped `ScheduledAudioEvent` contract (`onsetSample`, `offsetInBlock`, `seq`, `sourceId`, capture kinds + parameter/patchChange/panic/mute/suspend/resume), bounded preallocated event queue with deterministic `(offset, priority, seq, arrival)` ordering, per-source stale seq watermarks, staleAfterFrames age rejection, late policies (`drop` default, `applyAtBlockStart`, `reject`), overflow policies, MIDI CC mapping table and pitch-bend normalization.
- `src/host/baby-sound-realtime-engine.ts` — optional realtime engine: preallocated stereo scratch buffers, voice pool (max voices + bounded steal-tail reserve), deterministic voice stealing, ADSR + sustain pedal + safe release/panic/mute, pitch bend, modulation LFO, expression, microtonal cents, 13 playable patches (three-oscillator house synth, analogue, FM/PM, wavetable, noise, synth bass, acoustic piano, tine/reed electric pianos, drawbar organ, digital drum kit with hat choke, authorised sample playback, granular cloud), live effects rack with smoothed parameter automation and safe patch changes.
- `src/host/baby-sound-realtime-controls.ts` — AI-first discovery/control API: every meaningful instrument/effect/rack/granular/master parameter is machine-readable (path, group, kind, unit, range, current value, default, smoothing) with clamped safe set, read-only status, grant-checked `createRealtimeControlHost(engine, grants)`, `REALTIME_CONTROL_MANIFEST` and capability executors.
- `src/host/baby-sound-realtime-worklet.ts` + `src/host/baby-sound-realtime-browser.ts` — AudioWorkletProcessor entry (actual device sample rate, variable render quantum, preallocated processing, optional throttled telemetry, timing distribution with declared warmup) and browser host (`AudioContext`/`AudioWorkletNode`, message/request bridge, latency separation). Offline `RealtimeEngine.process` remains usable without a browser.
- `exhibit/realtime.html` + `exhibit/realtime.ts` + build script `scripts/build-realtime-host.mjs` — minimal diagnostic host (activation, patch selection, note/offset input, live controls, meters, status/latency estimates, master/mute/panic, Connect bridge hook).
- `benchmarks/realtime-qualification.ts`, `scripts/browser-realtime-check.mjs`, `scripts/browser-diagnostic-check.mjs` — performance and live AudioWorklet/browser qualification.

## Artificial Ears inventory (all labelled estimates, never hearing)

| Where | What |
|---|---|
| `analyseScore` (groovebox) | Structural: density, evenness, pitch range, velocity, accents, ratchets |
| `analyseHarmony` (groovebox) | Set-class interval vectors, tension index (semitone + tritone share) |
| `analyseContrast` (groovebox) | Per-section density dynamics; `-1` sentinel for fully silent sections |
| `analyseSamples` (render) | Peak/RMS/crest, LUFS estimate, centroid/rolloff, 4-band balance, masking-risk flags, transients |
| `analysePocket` (render) | Drum onset groups vs detected render transients (hit rate, mean/sd offset) |
| `summarizeSpectrum` (ears) | Maths spectrum shape → carrier, envelope trend, carrier-honesty verdict |
| `eventsForGraphicsFold` (groovebox) | Score events → Graphics `event_fold_value` shape (velocity + accent) |

## Acceptance mapping (packet checks)

- Deterministic SHA-256 WAV/MIDI replay — tests; MIDI exact-tick refusal preserved (`INEXACT_TICK_CONVERSION`).
- Sampler bounds/polyphony, permission refusal (`UNAUTHORIZED_CAPABILITY`), tuning (explicit, incl. 19-EDO render test), clipping (0 after normalization) — tests.
- Layer C examples — validated by check/plan in tests; central `simon doctor` wiring is Antigravity's step.
- Purity — no `node:*`, `eval`, `Function` in owned src; zero runtime dependencies.

## Known simplifications (honest)

- Space send = max resolved `spaceMix` across presets in the score (one global feedback delay), not per-track sends.
- Sampler polyphony is enforced as simultaneous voices (scheduled-window sweep), not total scheduled voices; looped/frozen voices count to window end.
- Transient detection is time-domain energy flux with a -60dBFS floor: sub-LSB flux is ignored by design; non-window-aligned steady tones can false-positive (frequency confirmation is Maths FFT lane).
- Instrument models are offline approximations, not sampled/human-auditioned instruments; no real-time claim. Sample libraries must be authorised user material. Theory interpretation labels (key, cadence, profile, tension) are separated from measured facts; audio-intel neural, heavy integrations are adapter scaffolds only (not bundled).
- OLA time-stretch is texture-grade, not transient-perfect warp; granular cloud is seeded scatter, not formant-aware.
- Pocket analysis counts co-timed drum stacks once; detector window-start bias (~-12ms at 512/22050) sits in the mean, the sd is the pocket.
- Orchestral presets are labelled approximations (phase/FM/sine), never sampled instruments.
- LUFS values are RMS-based estimates, not BS.1770 gated loudness.
- Interval tension is a set-class heuristic (semitone + tritone share); 19-EDO tritone is nearest-class by construction.
