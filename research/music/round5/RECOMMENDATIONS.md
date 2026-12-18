# RECOMMENDATIONS — SIMON-MUSIC-005 (handoff to Lucy / Antigravity)

## R1. Package the native vocabulary as an optional CREATIVE-001/LIBRARY-002 pack

The source pack `native/music_vocabulary.simon` (7,984 B, 45 definitions)
compiles and plans on clean production `641045c` with zero new syntax or core
changes, and is already usable via temporary prelude concatenation or
`SessionManager.restore`. Recommend:

1. Keep it as an **optional pack/module** (once `LIBRARY-002` native modules
   land) or as pure `std.music`/`std.pattern` functions where a JS stdlib
   implementation is materially cheaper. Do not put it in core.
2. Minimum native surface to expose (names can follow stdlib conventions):
   `scale_chord_shape`, `nearest_octave_step`, `voice_lead_octave`,
   `voice_lead_bounded`, `note_grid`, `motif_diatonic`, `motif_repeat`,
   `metric_accents`, `shape_arch`, `articulate`.
3. Ship the three dogfood pieces (`examples/piece_01..03.simon`) as verified
   authored examples with their committed JSON traces and oracle fixtures.
4. Module/pack versioning: attach content digest and compatibility to the
   pack; keep the prelude private-by-default when native module syntax arrives.

## R2. Align `musical_pattern` presentation capability with console profile

Observed directly: all three scores resolve to `role:"musical_pattern",
valid:true` with headless text fallback, but `renderPermitted:false` under
`CONSOLE_MANIFEST`/`createConsoleHost` grants because the presentation contract
requires `music.tone`, while console grants `console.play_tone`. Under
`createExhibitHost` grants (which include `music.tone`) `renderPermitted:true`
with `text`, `timeline_ribbon`, `audio_gate`. Recommendation: either map
console audio capability into the presentation check for the console profile,
or grant `music.tone` where appropriate, or define a console-specific
presentation adapter. Keep anti-accidental-rendering tag/tuning requirements.

## R3. Reuse the oracle/scripted fixtures as production conformance tests

Port these exact executable checks (all directly observed on clean 641045c,
zero oracle differences):

- **Vocabulary selftest** (`vocabulary_selftest.simon` + independent oracle):
  `chord4=[0,4,7,11]`, `nearest=[57,0,0,0]`, `vl_oct={cost:10,steps:[57,60,64]}`,
  `vl_bound` same, `vl_19={cost:16,steps:[-5,0,6]}`, `vl_plain={cost:154,
  steps:[9,12,16]}`, `diatonic=[2,5,9]`, accent/arch/artic grids as in
  `artifacts/vocabulary_selftest.json`.
- **Piece 1**: 4 tracks/18 events; tempo 104; tuning `12-edo`; fuel 6,384;
  alloc 606; oracle 0 diffs; lead articulation exact `3/8` for eighth notes;
  bounded voices `[-12,-15,-19,-17]`, `[-8,-12,-15,-13]`,
  `[-5,-8,-12,-10]`; selftest fuel 3,192/alloc 254.
- **Piece 2**: 4 tracks/44 events (perc 16 events = 11 notes + 5 rests);
  tempo 128; fuel 9,524; alloc 1,165; arp 16 events; oracle 0 diffs.
- **Piece 3**: 4 tracks/20 events; tempo 76; all tracks/events tuning
  `19-edo`; lead steps `[19,25,30,27,14,19,25,22]`; voices `[0,-5,-11,-8]`,
  `[6,0,-5,-2]`, `[11,6,0,3]`; fuel 7,300; alloc 651.
- **Session dogfood**: restore → plan tempo 104 → replace `fn piece_tempo`
  to 112 → plan 112 → stale old revision `STALE_REVISION` → invalid define
  `validation_error` with revision unchanged → undo 104 → redo 112 → export
  check/plan equivalence (10,145 B, sha256 `47e23003…`), effectsAdded 0.
- **Negative probes**: exact `INEXACT_TICK_CONVERSION`, `INVALID_RANGE`,
  `INVALID_ARGUMENT` (tracks >4, velocity >1) as recorded in
  `artifacts/dogfood_report.json`.

## R4. Fix or document two authoring friction points exposed by dogfood

1. **SessionManager top-level `let` with `on` handlers:** restored definitions
   with a top-level `let` plus an `on` handler lose the `let` binding from the
   handler's scope (observed while designing the pack). Our pack avoids it by
   using replaceable `fn piece_tempo() -> num = 104`. Either document this
   explicitly in the REPL guide or support top-level session bindings; native
   module export/import should preserve top-level constants/lets.
2. **Units convention:** production `std.pattern`/`std.time` use beats
   (`4/4 = 4/1r`), while research Rounds 3–4 prototypes used whole-note
   bar=1/1. Native pieces use production beats. Add a one-line units note in
   `std.music`/`std.pattern` describe docs or examples so authors do not mix
   conventions.

## R5. Constraint/error semantics for native music helpers (LANGUAGE-001 tie-in)

- `voice_lead_bounded` currently relies on `clamp` raising `INVALID_RANGE`
  when a register/leap intersection is empty. This is fail-closed and bounded
  (tested), but not a structured domain error. Once optional/outcome variants
  or closed result variants land (LANGUAGE-001), return an explicit
  `infeasible` result or `Result`-style value instead of deriving failure from
  `clamp`; also consider adopting Round 4's constrained DP/permutation solver
  (voices ≤6, candidate cap 8) as a separate optional function if global
  optimal assignment is needed. Keep the simpler tone-order-aligned helper as
  a documented, cheap baseline.
- `metric_accents` uses exact integer ticks at explicit PPQ and fails on
  `1/3` at PPQ 4 (`INEXACT_TICK_CONVERSION`). For tuplets, either adopt a
  rational divisibility helper (`isMultiple(onset, grid)`) in `std.time` or
  document PPQ selection as the exact grid contract. Do not silently round.
- Articulation is verified only as exact `duration × gate` shortening on note
  events (rests untouched), because production Score tracks have no gate or
  envelope fields. Do not add envelope/ADSR/synthesis fields to the Score
  contract yet; keep synthesis host-side and add fields only when a concrete
  host need is qualified.

## R6. Boundaries and evidence rules

- Clean snapshot `641045c` (`git archive` + `tsc`) was directly tested; the
  production worktree later had uncommitted `src/core/modules.ts` changes which
  this lane did not test or claim. Any independent acceptance must pin a clean
  commit/build hash. Our observed `dist` hashes for clean snapshot and
  prebuilt production dist matched (`core checker c2813b77…`, `pattern
  d60b49e8…`, `music 80513f61…`, `repl session 50d696dc…`).
- No human audio audition, no comparative model evaluation, no MIDI/DAW/plugin
  feature, no new dependencies. Preserve previous rounds and MIT-compatible
  provenance.

## R7. Explicitly deferred / rejected

- Full native module import/export syntax, package registry, or version solver
  (owned by `LIBRARY-002`).
- Tracker sample engine, envelopes/synthesis in the pure Score contract, MIDI
  notation/export, real-time scheduler/audio cancellation (separate lanes),
  large generated arrangement libraries.
- Claiming subjective musical quality or AI model advantage without human
  audition and authorized measured trials.

## Acceptance mapping (packet → evidence)

| Packet requirement | Evidence |
|---|---|
| Native creative vocabulary for Simon/Glass 78 direction without production edits | `native/music_vocabulary.simon` pure Simon; direct check/plan on clean 641045c snapshot; no production writes |
| Musical dogfood | 3 authored `.simon` pieces executed directly by clean 641045c SUT; committed traces; `artifacts/dogfood_report.json`; FINDINGS M5-2–M5-4 |
| Preserve previous rounds / own worktree only | all new files under `research/music/round5/`; previous commits untouched; temp clean snapshot built read-only via git archive |
| Original/MIT-compatible work, cite sources | original code; reused lane Round 2–4 concepts/helpers; `SOURCES.md`; no third-party code copied |
| Executable prototype/tests/independent oracle | native pack + 3 pieces + selftest; `native_oracle.mjs`; `music5.test.mjs` 10/10 pass on clean snapshot; 0 oracle diffs |
| Recommendations, measurements, limitations | `RECOMMENDATIONS.md`, `EXPERIMENTS.md`, FINDINGS M5-7/M5-8, bench output |
| No claims of SUT success unless directly tested | direct SUT results reported for clean 641045c snapshot only; dirty working-tree edits explicitly excluded |
| Publish existing research branch, verify remote SHA, compact receipt to Lucy | commit(s) on `research/music`; `RECEIPT.md` with tested code SHA; remote verification |
