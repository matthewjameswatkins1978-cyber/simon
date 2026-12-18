# FINDINGS — SIMON-MUSIC-005 (Round 5)

Packet: SIMON-MUSIC-005 — *Native creative vocabulary and musical dogfood*.
Authority Matthew; coordinator Lucy; production owner Antigravity.
Labels: **[E]** established · **[X]** directly tested/measured this round ·
**[H]** hypothesis · **[S]** speculation. Round 1–4 preserved untouched; this
round adds only `research/music/round5/`.

## M5-1. Direction and observed SUT provenance

**[E]** The agreed roadmap (`docs/SIMON-0.1-ROADMAP.md` at
`ace6696646a4d78a4f3d37df81d49a4af6ace2ef`) sets the 0.1 direction: native
modules/imports (`LIBRARY-002`) and variants/options (`LANGUAGE-001`) come
before `CREATIVE-001` integration of qualified music/graphics/math research as
optional packs with actual authored examples; subjective audio claims require
human audition; production main/implementation remain behind acceptance gates.
**[E]** Latest observed production receipt is `641045c` (`SIMON-REPL-002C`,
not independently accepted); SIMON-REPL-001 architecture/receipt at `8b5d984`
and `SIMON-REPL-002` receipt were read read-only.

**[X]** Direct testing provenance: the production worktree `F:\Projects\simon`
was at HEAD `641045c` but became **dirty during this round** with uncommitted
`src/core/modules.ts` edits etc. (not tested or claimed here). We therefore
rebuilt a **clean archive snapshot of `641045c`** in an OS temp directory
(`git archive 641045c` → `tsc`, exit 0) and directly tested that snapshot. Its
compiled `checker.js`/`pattern.js`/`music.js`/`repl/session.js` SHA-256 hashes
were identical to the prebuilt production `dist` files observed earlier; all
claims below are for that clean 641045c build only. No production files,
worktrees, merges, network, or paid calls were touched.

## M5-2. The native vocabulary pack works in production Simon today

**[E]** Production 641045c already exposes: `std.music` `scale_chord` (fixed
`[0,2,4]` triad), `voice_lead` (sorted L1 on concrete steps), `scale_degree_edo`,
`degree_of_step`, `wrap_step`, `cents_of_edo`/`step_to_hz_edo`; `std.pattern`
`note`/`rest`/`onsets`/`rotate`/`reverse`/`transpose`/`invert`/`euclid`/
`query_window`/`stack`/`with_pitches`/`scale_time`/`canon`/`chord`/`track`/
`arrange`; `std.scene`; `musical_pattern` presentation contract; REPL
transactional sessions with restore/plan/replace/stale/undo/redo/export.
Native module/import syntax and variants/Result/Option are not available yet.

**[X]** `native/music_vocabulary.simon` is a pure Simon source pack (7,984 B,
190 lines, 45 definitions: 19 types + 26 fns, no top-level `let`, no host
capability calls, no new syntax) extending that baseline with:

- arbitrary-shape scale chords (`scale_chord_shape`; e.g. 4-note `[0,2,4,6]`
  → `[0,4,7,11]` in 12-EDO major);
- octave-nearest and register/leap-bounded per-voice assignment in the
  production `{cost, steps}` shape (`nearest_octave_step`, `voice_lead_octave`,
  `voice_lead_bounded`); self-test: C major `[60,64,67]` → vi `[57,60,64]`
  cost 10 under bounds vs production `music.voice_lead` cost 154;
- compact pitch grids (`note_grid`), scale-aware motif development
  (`motif_diatonic`, `motif_repeat`), exact-tick metric accents
  (`metric_accents`), phrase arch dynamics (`shape_arch`), and exact rational
  gate articulation (`articulate`).

All primitives compile/plan in production 641045c and match the independent JS
oracle (`prototypes/native_oracle.mjs`) with **0 differences** on the selftest
(12 fields incl. voice leading, accents, arch, articulation, diatonic motif,
grid onsets). Selftest uses **3,192 fuel / 254 allocations / depth 4 / 0
actions** (limits 50,000 / 10,000 / 32).

## M5-3. Three native musical pieces dogfood the vocabulary directly

**[X]** Each piece is authored in native Simon and checked/planned directly by
the clean 641045c SUT. Independent JS oracle reconstructs the full expected
score (track names/instruments/tuning, exact rational onsets/durations, steps,
velocities) and reports **0 differences**; repeated plan calls are byte-identical
(deterministic):

| Piece | Tuning | Tracks / events | Source bytes | Fuel / allocations / depth | Plan median |
|---|---|---|---:|---:|---:|
| `piece_01_metric_survey.simon` — Metric Survey | 12-EDO | 4 tracks (lead sawtooth 6, bass triangle 4, alto square 4, soprano sine 4), 18 events | 2,614 | 6,384 / 606 / 5 | 1.99 ms |
| `piece_02_pulse_grid.simon` — Pulse Grid | 12-EDO | 4 tracks (lead square 8, bass triangle 4, arp sawtooth 16, perc noise 16 incl. 5 rests + 11 notes), 44 events | 2,590 | 9,524 / 1,165 / 5 | 3.50 ms |
| `piece_03_nineteen_bells.simon` — Nineteen Bells | 19-EDO | 4 tracks (lead sine 8, bass triangle 4, alto square 4, soprano sawtooth 4), 20 events | 2,717 | 7,300 / 651 / 5 | 1.98 ms |

**[X]** Piece 1 combines one-bar 12-EDO melody (`metric_accents` bar hierarchy
+ `shape_arch` + `3/4` gate articulation) with C-major I–vi–IV–V harmony using
strict voice identities and bounded registers/leaps; its harmony moves
`[-12,-8,-5] → [-15,-12,-8] → [-19,-15,-12] → [-17,-13,-10]` (bounded
octave-nearest, cost 10+11+6=27 vs production concrete `music.voice_lead`
baseline 43). Piece 2 is a two-bar four-track grid using accented/arched lead,
Euclid percussion bars, chord arpeggios and long bass notes. Piece 3 uses an
explicit 19-EDO diatonic scale, a diatonic motif shift concatenated with the
base motif, 19-EDO bounded octave-nearest harmony, and all events/tracks carry tuning
`"19-edo"` (no 12-EDO/MIDI fallback). Presentation auto-detection returns
`musical_pattern` valid for all three with headless text fallsbacks.

## M5-4. Musical dogfood works through the transactional REPL today

**[X]** Loaded prelude + piece 1 into clean 641045c `SessionManager` (`profile:
"console"`, `withStdlib: true`) via `splitTopLevelDefinitions` + `restore`
(52 definitions, revision/contentHash ok); `plan(execute:false)` returned the
same state as direct `check/plan` (fuel 6,384, allocations 606, effectsAdded 0,
hostEffectStatus none). `replace` of `fn piece_tempo() -> num = 104` with `112`
committed cleanly; plan then produced tempo 112. A plan against the old
revision returned `stale_revision`/`STALE_REVISION`; an invalid `define`
(`fn broken( -> num = 1`) returned `validation_error` with the prior revision
unchanged. `undo` restored tempo 104; `redo` restored 112 (observed tempo
sequence `104 → 112 → 104 → 112`). `export` source (10,145 B, sha256
`47e23003…`) directly checked/planned identically to the redo state. No host
effects were added. Piece 2 and 3 also restored/planned identically through
SessionManager (53/54 definitions; direct-state match true).

**[H]** Native module syntax (`LIBRARY-002`) would let this pack be imported
instead of prepended; until then `splitTopLevelDefinitions` restore works, with
the caveat below about top-level `let`.

## M5-5. Negative probes are explicit/fail-closed

**[X]** Direct SUT probes all type-checked valid and failed closed at plan:
- `metric_accents` on a note at onset `1/3` with `ppq=4` →
  `INEXACT_TICK_CONVERSION` (`1/3 at ppq=4 is not an exact integer tick`);
- infeasible bounded voice register `[0,3]` with max leap 1 for target pc →
  `INVALID_RANGE` (`clamp min 0 > max -1`);
- `pattern.arrange` with 5 tracks → `INVALID_ARGUMENT`
  (`requires 1..4 tracks, got 5`);
- `pattern.chord` velocity `1.2` → `INVALID_ARGUMENT`
  (`velocity must be in [0, 1]`).

## M5-6. Production presentation/capability friction observed

**[X]** `resolvePresentation` auto-detects `musical_pattern` valid and provides
headless text fallback for all three pieces, but `renderPermitted` is **false**
under console-profile grants because the `musical_pattern` contract requires
capability `music.tone`, while `CONSOLE_MANIFEST` grants `console.play_tone`
(no `music.tone`). With exhibit-profile grants (`createExhibitHost`), which
include `music.tone`, `renderPermitted` is **true** (mechanisms text,
timeline_ribbon, audio_gate). This is a concrete integration wire to align,
not a vocabulary bug.

## M5-7. Resource and source-size measurements

**[X]** Local medians (Node v24.19.0, clean 641045c snapshot, 5 timing blocks):
plan piece1 1.99 ms, piece2 3.50 ms, piece3 1.98 ms; selftest 0.70 ms;
production `demo_02` 0.38 ms (6 events, fuel 422, alloc 124); `demo_03`
1.67 ms (24 events, fuel 1800, alloc 527). SessionManager open+restore
(prelude+piece1) 5.86 ms; bare `replace` 8.24 ms; bare `plan` 5.19 ms
(derived vs earlier 12 ms run including setup). Full table in `EXPERIMENTS.md`.
Pieces use ≤19% of maxFuel, ≤12% of maxAllocations, source+prelude ~10.6 KB
(<32 KB check source cap), definitions 52–54 (<128 session cap). No token
claims are made; byte/line/definition counts are observed directly.

## M5-8. Honest limitations / negative results

- **Native voice-leading helper is deliberately simpler than Round 4's exact
  solver:** `voice_lead_bounded` assigns each voice its own supplied tone slot
  (tone-order aligned) and picks the nearest octave within register/leap
  bounds. It does not search tone permutations; Round 4's DP/constraint solver
  remains the reference for global optimum (and is ~3–5× slower than baseline
  compact L1 on tiny cases). Infeasible bounds currently surface as
  `INVALID_RANGE` from `clamp` because Simon 0.1 (641045c) has no
  Option/Result/variant values to return structured infeasibility; a native
  module should wait for LANGUAGE-001 or expose explicit validity records.
- **Metric accents need exact tick grid:** `time.to_ticks` correctly rejects
  `1/3` at ppq 4; triplets require a PPQ divisible by 3 or an explicit rational
  divisibility helper. This preserves exact rational timing rather than
  guessing.
- **Score schema lacks gate/envelope fields:** production track events carry
  only `{onset, duration, value}`; articulation is implemented by exact
  rational duration shortening (onsets unchanged), and envelopes/instrument
  synthesis remain host-side (no audio audition or subjective quality claim).
  Four-track tracker-like pieces are authored via pattern grids/euclid rather
  than literal tracker cells.
- **No native modules/imports yet:** vocabulary is a prelude concatenated (or
  SessionManager-restored) source pack; no claims about uncommitted native
  module work in the dirty production worktree.
- **SessionManager top-level `let` caveat:** `splitTopLevelDefinitions` +
  restore with an `on` handler retains `fn`/`type`/`on` definitions; top-level
  `let` bindings beside a handler are not visible in the restored module, so
  the pack uses `fn piece_tempo() -> num = …` (replaceable) instead of `let`.
- **No human audition / no AI model trial:** direct deterministic execution and
  oracle checks only; no paid calls, no live model claims.
