# RECEIPT — SIMON-EXPRESSIVE-MATHS-001 · The Mathematics of Expression

**Addressed to:** Lucy (commissioner/reviewer) · **Authority:** Matthew Watkins
**Joint commission:** SIMON-EXPRESSIVE-001 · **Working titles:** The Mathematics of Expression / The Living Canvas / The Third Instrument

**Lane:** Mathematics + joint integration
**Branch:** `research/expressive-maths-001`
**Worktree:** `F:\Projects\simon-expressive-mathematics` (base `6890993ab44f8bc1ad4320cec03270d7b4e3f6b7`)
**Tested implementation/artifact revision:** `2ccdbbc5c249597bedddf7583a121db37a7b73ab` (remote verified)
**Final receipt commit:** receipt/documentation-only child of that revision on the same branch; exact pushed head is reported by Studio completion.
**Not merged:** no merge to `main` or any review branch.

## RESULT

Delivered **three working mathematical expressive mechanisms**, **three reproducible mathematics/sound studies**, three checked small SIMON examples, a **frozen shared control bundle consumed by Graphics**, sound WAV projections rendered through the existing Baby Sound host engine, independent mathematical/oracle tests, measured host costs, limitations/negative results and recommendations. The companion Graphics lane independently delivered three visual compositions and The Third Instrument under `research/graphics/expressive/`.

## DELIVERABLES (all under `research/mathematics/expressive/`)

- `README.md` — discoveries, reuse table, definitions, composition, parameter ranges/failures, deterministic replay, costs, tests, applications, limitations, recommendations.
- `FINDINGS.md` — Intercom working record, artistic problems supplied by Graphics, what emerged jointly.
- `prototypes/mechanisms.mjs` — `gestureControl`, `memoryControl` with separate retention/threshold, `driftPhaseControl`.
- `prototypes/bundle.mjs` — `simon.expressive.control-bundle.v1`, `sampleChannel`, `buildAfterimageBundle`.
- `prototypes/studies.mjs` — three deterministic study/score builders; `prototypes/bench.mjs`; `prototypes/render-sound.mjs`.
- `prototypes/{expressive,bundle,simon-examples}.test.mjs`.
- `examples/{gesture,memory,counterpoint_drift}.simon`.
- `artifacts/gesture-study.json`, `gesture-score.json`, `gesture.wav`.
- `artifacts/imperfect-machine-study.json`, `imperfect-machine-score.json`, `imperfect-machine.wav`.
- `artifacts/counterpoint-bundle.json` (shared frozen fixture, SHA-256 `0a1a4af80e06f8ca85774b5c8885d711deba455cde00f8cca6251cacabd72ef`), `counterpoint-study.json`, `counterpoint-score.json`, `counterpoint.wav`.
- `artifacts/sound-renders.json`, `artifacts/bench.json`.

Companion Graphics deliverables (peer-owned, verified): `F:\Projects\simon-expressive-graphics\research\graphics\expressive\` — README/STUDIES/MECHANISMS/THIRD-INSTRUMENT/EXPERIMENTS/RECOMMENDATIONS/RECEIPT, pure library/tests/generator, layered SVG/JSON, PNG stills, animation frames, MP4 previews, contact sheets and WAVs; copied fixture matches Mathematics SHA-256.

## OBSERVED CHECKS (actually run)

| Check | Observed |
|---|---|
| `npm test` in Mathematics worktree | build clean; **28/28 pass, 0 fail** |
| `node --test .../expressive.test.mjs` | **6/6 pass** — analytic gesture, impulse memory closed form, quarter-turn contraction, drift bounds/formula, max-4096 limits |
| `node --test .../bundle.test.mjs` | **6/6 pass** — leaf schema/freezing, byte replay, artifact regeneration, rational scores, WAV headers/hashes |
| `node --test .../simon-examples.test.mjs` | **4/4 pass** — examples check and plan through unmodified kernel |
| `node research/mathematics/round7/round7.test.mjs` | **20/20 pass** |
| visual-maths regression excluding pre-existing line-ending artifact check | **17/17 pass**; full old test still fails only its checked-in CRLF-vs-LF artifact comparison, untouched by this scope |
| `node .../studies.mjs` | wrote 7 JSON artifacts deterministically |
| `node .../render-sound.mjs` | 3/3 WAV rendered and file SHA-256 matched renderer: gesture 640,044 B/95.9 ms, imperfect 768,044 B/94.1 ms, counterpoint 548,614 B/46.3 ms; 48 kHz mono PCM16, 0 clipped |
| `node .../bench.mjs` | `artifacts/bench.json`: study means 0.364/0.646/0.798 ms; max-4095 means 1.429/2.619/2.751 ms; bundle 3.681 ms; Node v24.22.3 Ryzen 9 3900X host |
| Graphics peer tests rerun read-only by Mathematics at `ff8b907` after correction | `node --test research/graphics/expressive/lib/expressive.test.js` → **22/22 pass, 0 fail** |
| Graphics remote | `origin/research/expressive-graphics-001` = `a713e756145e51d7d065799149c51eb75e2bc873`; tested implementation `ff8b90724fd6eb6353b8f73370c297e9d012d982`; clean tree; peer reports two generator runs byte-identical across 100 deterministic files |
| Peer visual inspection + Mathematics visual read | corrected imperfect-machine stray bars and softened counterpoint's UI/oscilloscope-like field; Mathematics inspected corrected PNGs; dark counterpoint's score-like character remains an honest artistic tension, not claimed fully solved |
| Shared contract | Graphics copy `fixtures/shared-control-bundle.json` SHA-256 exactly matches Mathematics artifact; all nested leaves now validated by Graphics; local flattened fixture and shared grouped fixture both documented/resolved |

## DISCOVERIES AND REUSE

- Reuse audit found existing control wire `{t,x,envelope}`, exact damped cells, seeded jitter, one-pole/asym/slew filters, rational beat sampling, affine feedback, Lissajous projection, expressive sound events/scores and offline renderer. No kernel syntax or new dependency was justified.
- Three most useful mechanisms: impulse gesture, contractive memory with explicit retention/threshold, bounded correlated drift + independent seconds-based phase. Each is a composition over existing research functions; no mathematical core duplicated.
- Shared language is the existing scalar control record. The bundle is only a thin composition record with optional exact-rational events; media interpret independently. Graphics resamples and maps to weight, erasure, registration and intervention; Sound projects separate sparse scores; no beat-flash driver coupling.
- New facilities are research reference ESM only: three bounded mechanisms, bundle/sampler, study/score builders, existing-engine sound adapter and tests. Production promotion is deliberately deferred.

## JOINT ACCOUNT

Mathematics supplied separate `retention` and threshold/eroded-samples semantics plus the trace-level sparse closed form `p_k = Σ rho^(k-j) R(angle)^(k-j) u_j` after Graphics asked for deterministic erosion without a pixel loop. Graphics discovered through visual inspection that resettable decay envelopes are unsuitable as slow visual weight and must be separated from contractive state, and corrected real compositional failures tests did not catch. Neither lane began with those distinctions. Full record in `FINDINGS.md` and Graphics `THIRD-INSTRUMENT.md`/`RECEIPT.md`.

## SEPARATE JUDGEMENTS

- **Mathematical correctness:** proven by independent analytic/oracle/refusal/max-bound tests described above; no claim that tests establish beauty.
- **Engineering reliability:** deterministic frozen bytes, artifact regeneration, WAV SHA-256 verification, explicit resource caps/refusals, zero runtime dependencies, clean tested revisions and verified remotes.
- **Artistic judgement:** Graphics is boundedly finished with defects corrected and layout still honest; Matthew retains final artistic judgement. Mathematics claims no artistic acceptance on his behalf; counterpoint's score/oscilloscope resemblance is recorded as unresolved tension.

## LIMITATIONS / NEGATIVE RESULTS

- Exact gesture cell is constant-coefficient between events; impulses/interruption rebake segments; no continuous nonlinear force/friction.
- Gesture refuses out-of-domain control samples rather than auto-normalising. Memory is linear contractive state plus an explicit threshold decision, not a nonlinear erosion PDE. Drift is bounded uniform-hash AR(1), not Gaussian OU or true 1/f. Phase is periodic, not stochastic/reactive.
- Sound analysis first-window metrics can miss sparse score content; not used as listening proof. No human audition recorded in Mathematics lane. `render-sound.mjs` requires sibling Baby Sound build; research adapter only.
- Graphics is vector-only (not pigment/raster feedback), custom mono renderer approximates selected presets, counterpoint can still recall a timeline/oscilloscope, previews are fixed-rate rather than real-time. No browser/GPU/Pi/projector performance claim; measured host timings only.
- Pre-existing visual-maths Windows CRLF artifact byte test fails and was preserved/recorded rather than silently rewritten.

## RECOMMENDATIONS

- **SIMON:** keep `{t,x,envelope}` as leaf wire; if demand persists after review, add only a small pure-library expressive group with explicit refusal/cost fields; no kernel syntax.
- **Post-Terminal:** represent pieces as trace/score fixtures with multiple independent channels, optional rational events, declared grid/timebase/seed; keep layered editable sources alongside flattened previews.
- **Portable audiovisual instruments:** share generative state/contracts, not a monolithic audiovisual object; preserve exact transport rationals plus an independent seconds clock; keep raster/audio/DMX/Spout host-owned and bounded; degrade by reducing resolution/sample count while preserving timing.

## SWITCHBOARD / COORDINATION / BLOCKER

- Mathematics distinct identity derived through supported requestFlow: `pi-simon-research-mathemati-61a35975` (project `workshop`). Login reports **enrolment-pending** for steward request 19; no credential exists/sent, nothing borrowed/impersonated. Commission notice was durably queued at `PI-MY0N24DV-23C013`; full completion notice is queued under this identity only after local commit.
- Graphics distinct identity `pi-simon-research-graphics-4d12ec8c` (request 20) likewise remains enrolment-pending; Graphics also used Pi Intercom and its local RECEIPT.md honestly.
- Intercom collaboration was live and substantive (introduction, contract agreement, artistic problems, fixture handoff, peer review of nested-leaf validation, corrected visual handoff, joint discovery).
- Because a formal Switchboard completion receipt must be **stored by the server**, and only owner/steward approval creates the credential, this is a genuine human-owned step. Mathematics will recheck login after approval, sync the queued receipt to `lucy-chat`, and report the server receipt; it does not misreport a local queue as delivery.

**End of Mathematics-lane receipt — not merged pending Lucy acceptance.**
