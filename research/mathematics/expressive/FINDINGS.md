# SIMON-EXPRESSIVE-001 — Mathematics findings and working collaboration record

**Mathematics endpoint:** `pi-simon-research-mathemati-61a35975` (project `workshop`, distinct requestFlow identity; approval pending at time of writing).
**Graphics peer:** `pi-simon-research-graphics-4d12ec8c`, live Pi Intercom session `01a2a4c2-b0bd-70ab` in `F:\Projects\simon-research-graphics`, writing `F:\Projects\simon-expressive-graphics` on `research/expressive-graphics-001`.

## Reuse audit before implementation

Inspected before adding code:

- `F:\Projects\simon-research-mathematics`: `research/mathematics/round7/osc.mjs` and tests (exact rotation/spiral cell, 20/20); `research/mathematics/visual-maths/prototypes/{harmonic,control,study}.mjs` and tests; `research/mathematics/visual-maths/{RECEIPT,COMPUTATIONAL,RECOMMENDATIONS}.md`; `src/core/builtins.ts`; `examples/*.simon`; package/build invariants.
- `F:\Projects\simon-baby-maths`: `src/baby/maths/{control,signal,motion,beat,filter,trace,sample,chain,index}.ts`; `src/baby/connect/modulation.ts`; `src/baby/shared/contracts.ts`; `docs/SIMON-BABY-001.md`; `docs/baby/packets/SIMON-BABY-MATHS-001.md`; `examples/baby/maths/README.md`, `demo.simon`. Existing control wire already covers LFO/ADSR/ramp/seeded walk/damped cell, filters, beat sampling and traces; standard library already has oscillator/music/pattern/graphics capabilities.
- `F:\Projects\simon-baby-sound`: `src/baby/sound/{expressive,expressive-machine,composition,groovebox,index}.ts`; `src/host/baby-sound-render.ts`; package/tests inventory. Existing expressive events, exact rationals, scores and offline WAV rendering already cover sound projection.
- `F:\Projects\simon-baby-graphics`: `src/baby/graphics/{animation,imperfection}.ts`; research inventory and `research/graphics/lost-languages/ORCHESTRATION.md`. Graphics owns visual media and rendering.
- Baseline observations: no new kernel syntax needed; old visual-maths artifact byte check is CRLF-sensitive on this Windows checkout (17 non-artifact tests pass, artifact check fails before any new work); current repo kernel 28/28 pass; round7 20/20; sibling Baby Sound 351/351 pass. Existing prior failure is recorded, not patched as unrelated scope.

## Selection after inspection

Six directions were surveyed (gesture, memory, controlled imperfection, tension/release, independent temporal structures, form/transformation). Already-shipped facilities cover substantial portions of all six, so this commission added only three composable mechanisms rather than six modules:

1. **Impulse gesture** because existing damped controls describe free decay but not decisive attacks/resets as a reusable vocabulary.
2. **Contractive memory** because existing one-pole filters smooth a signal but do not expose a 2-D rotation/accumulation with explicit retention and threshold for erosion.
3. **Bounded correlated drift + independent phase** because seeded jitter exists but correlated slow misregistration and a declared seconds-based visual phase were not packaged together.

## Working Intercom exchange (substantive messages)

1. Mathematics introduced itself and proposed **AFTERIMAGE / COUNTERPOINT**: shared deterministic expressive stream + independent media projections, chamber music not nightclub visualiser.
2. Graphics accepted the direction and the `simon.expressive.control-bundle.v1` shape, on two constraints: leaf channels remain `baby.maths.control-signal.v1`; rational events stay optional and channels independently addressable. No shared clock forced beyond `t`.
3. Graphics supplied the artistic problems: memory should give erosion/accumulation with per-mark retention and a threshold scalar; drift should be slow misregistration + independent non-beat phase for stillness/intervention, not beat flashes; gesture should privilege overshoot/interruption. Graphics asked for trace-level erosion avoiding per-pixel loops and a small embeddable fixture.
4. Mathematics revised `memoryControl` before freezing the bundle: added explicit `threshold`, a separate `retention` signal, `erodedSamples` metric and closed-form sparse trace `p_k = Σ rho^(k-j) R(angle)^(k-j) u_j`; froze 8-channel / 481-point fixture (260,954 bytes compact, 504,499 pretty); notified Graphics with path and semantics.
5. Graphics rendered and visually inspected all three compositions, caught two real compositional defects tests missed (stray full-height key-plate bars in The Imperfect Machine; a UI/oscilloscope-like field and jagged gesture in Counterpoint), corrected them, and re-rendered. Mathematics independently ran Graphics' final tests read-only (22/22 at tested SHA ff8b90724fd6eb6353b8f73370c297e9d012d982; final pushed receipt commit a713e756145e51d7d065799149c51eb75e2bc873) and inspected the corrected PNGs. The dark counterpoint's score-like tension is recorded honestly, not claimed fully resolved.
6. Mathematics peer review found Graphics' bundle validator initially checked only each grouped channel's primary x leaf; Graphics addressed it by validating every nested leaf and testing the shared grouped fixture. Graphics' copy of our fixture has exact SHA-256 0a1a4af80e06f8ca85774b5c8885d711deba455cde00f8cca6251cacabd72ef.

## What emerged jointly that neither likely would alone

- **Separation of residual state from erosion threshold.** Mathematics started with a fading state and an envelope derived from it. Graphics' broken-ink/registration-ghost need exposed that the medium needs nonlinear erasure as a separate decision. The result keeps `x/y` linear and contractive, emits `retention` independently, and reports threshold/eroded sample counts so the artist can threshold without changing dynamics.
- **Trace-level large-field erosion economy.** Graphics asked for non-repeating-looking erosion across a large field without per-pixel cost. Mathematics supplied per-mark `rho^age` (O(1)) and sparse closed-form superposition O(events ≤64), so Graphics can compute weights at frame/mark granularity and render pixels only where composition needs them. This connects an artistic field concept to a mathematical cost contract.
- **Resettable envelope is not slow visual weight.** Graphics found through visual inspection that a resettable decay envelope jumps abruptly (0.88 in one beat) and is unsuitable as slow visual weight; it must be separated from contractive memory state. This deepened our joint retention/state distinction.
- **Non-beat visual time as an explicit seconds-domain projection.** Graphics asked that drift map to misregistration and phase to stillness/intervention rather than flashes. Mathematics kept the phase frequency in seconds (0.137 Hz, period 14.6 s) independent of 84 BPM (0.714 s/beat), while sparse rational events cue sound. This makes the image potentially still while sound moves and prevents the work degenerating into a visualizer.
- **Sparse silence as intentional structure.** Gesture interruption is a zeroed second-order state with no note in the score; the third score contains only five events over eight beats. Both lanes treat withholding as a first-class action rather than an absence to fill.

## Current status of separate judgements

- **Mathematical correctness:** established by independent analytic/oracle tests, refusal checks and exact maximum-bound tests in our lane.
- **Engineering reliability:** deterministic replay bytes, score/WAV hashes, bounded artifact sizes and measured host costs in our lane. Graphics reliability is owned/tested by Graphics.
- **Artistic judgement:** Graphics visually inspects its compositions; Lucy independently reviews technical work; Matthew retains final artistic judgement. Mathematics does not equate passing numerical tests with expressive quality.
