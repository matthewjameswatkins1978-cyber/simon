# Simon Baby Sound (`baby.sound`) — Stage B surface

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
| `contracts.ts` | `CreativeComponentContract` overlays (groovebox, synth voice, sampler, artificial ears) |
| `index.ts` | `baby.sound` pure Simon library + `BabyFrameworkContribution` |

Host: `src/host/baby-sound-render.ts` (grant-gated offline ADAA2-LUT renderer
reusing unchanged `audio-synth.ts`; deterministic headroom normalization;
rendered Artificial Ears) and `src/host/baby-sound-sampler.ts` (host-owned
12-bit multivoice sampler ≤8 voices; pitch/reverse/loop/slice; OLA
time-stretch, granular cloud, stutter, transient detection, linear/hold interpolation character, tempo warp)..

## Acceptance mapping (packet checks)

- Deterministic SHA-256 WAV/MIDI replay — tests; MIDI exact-tick refusal preserved (`INEXACT_TICK_CONVERSION`).
- Sampler bounds/polyphony, permission refusal (`UNAUTHORIZED_CAPABILITY`), tuning (explicit, incl. 19-EDO render test), clipping (0 after normalization) — tests.
- Layer C examples — validated by check/plan in tests; central `simon doctor` wiring is Antigravity's step.
- Purity — no `node:*`, `eval`, `Function` in owned src; zero runtime dependencies.

## Known simplifications (honest)

- Space send = max resolved `spaceMix` across presets in the score (one global feedback delay), not per-track sends.
- Sampler polyphony is enforced as simultaneous voices (scheduled-window sweep), not total scheduled voices; looped/frozen voices count to window end.
- Transient detection is time-domain energy flux with a -60dBFS floor: sub-LSB flux is ignored by design; non-window-aligned steady tones can false-positive (frequency confirmation is Maths FFT lane).
- OLA time-stretch is texture-grade, not transient-perfect warp; granular cloud is seeded scatter, not formant-aware.
- Orchestral presets are labelled approximations (phase/FM/sine), never sampled instruments.
- LUFS values are RMS-based estimates, not BS.1770 gated loudness.
