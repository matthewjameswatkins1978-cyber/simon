# RECOMMENDATIONS — SIMON-MUSIC-004 (handoff to Lucy / Antigravity)

## R1. Compact vocabulary over existing records + a performance Event record

Preserve Round 3 `Segment{value:{kind,step,value},duration}` and explicit tuning.
Add an optional pure-library surface shaped by this prototype:

```text
VoiceSpec  = { id: text, step: int, min: int, max: int, maxLeap?: int }
Event      = { track: text, onset: Rat, duration: Rat, gate: Rat, step: int,
               velocity: num >= 0, instrument: text | null, tuning: Tuning | null }

music.voice_lead_constrained(voices: list<VoiceSpec>, chord: list<int>,
                             octave_steps: int, enforce_order: bool) -> Result
music.voice_lead_progression(entries, root, intervals, octave_steps,
                             shape, voices, enforce_order) -> ProgressionResult
pattern.develop_motif(motif: list<Segment>, ops: list<MotifOp>) -> list<Segment>
pattern.motif_sequence(motif: list<Segment>, variants, gap?: Rat) -> list<Segment>
music.segments_to_events(pattern: list<Segment>, track, instrument?,
                         tuning?, articulation?) -> list<Event>
music.envelope_at(envelope, offset: Rat, gate: Rat) -> num
tracker.build({rows, rowDuration, instruments, tracks}) -> TrackerPattern
pattern.replace_window(events: list<Event>, start: Rat, end: Rat,
                       tracks?: list<text>, replacement: list<Event>) -> list<Event>
```

`Result`/`ProgressionResult` should expose `ok`, `cost`, `to`/`movements`,
`statesEvaluated`, `bound`, and explicit failure reason (`INFEASIBLE`,
`NO_FEASIBLE_REGISTER_CANDIDATE`) rather than throwing for unsatisfiable
constraints. Tracker/WAV rendering and live revision sessions should remain
host/optional-library concerns, not core kernel syntax.

## R2. Keep SIMON-REPL-001 session semantics for live replacement

Our `createPatternSession` deliberately mirrors SIMON-REPL-001:
- candidate validated before commit; invalid edit or bound violation leaves
  the live revision unchanged;
- `baseRevision` must equal live revision or `STALE_REVISION` is returned;
- unsuccessful/superseded edits are not committed; divergent commit truncates
  redo; undo/redo restore snapshots without replaying host effects;
- history snapshots and event counts bounded; replay from the committed
  operation log reproduces final digest/events.
`pattern.replace_window` is the pure function; revisioning belongs in
`src/repl/`/host. Do not put mutable session state or audio side effects in
Simon core. For REPL presentation, adapt Event lists to the existing tagged
`{ kind: "musical_pattern", segments, tuning }` presentation contract (explicit
tag + tuning required; no accidental rendering of ordinary records).

## R3. Explicit tuning and event timing invariant

Every pitched Event carries an explicit tuning context (`{kind:"edo",steps}` or
`{kind:"just",steps,ratios}`); no default 12-EDO or MIDI conversion anywhere.
`onset`, `duration` and `gate` are canonical Rat records; `gate <= duration`;
articulation changes only exact gate and velocity accent; envelopes use exact
rational boundaries (`attack/decay/release`) and float conversion happens only
at render. Tempo/seconds conversion stays a host/render parameter. Add invariant
tests that accent/phrase/articulation never alter `onset`/`step`/`duration`
(only gate/velocity), and that tuning change never alters event timing or
values.

## R4. Bounded algorithms and baseline comparison

- **Voice leading:** `maxVoices = 6`; `maxCandidatesPerPair = 8` (reject wider
  registers with a clear bound error rather than truncating); exact DP states
  bounded; expose `worstTransitions`/`worstCostPerTransition` and actual
  `statesEvaluated` in results/traces. Keep unconstrained L1
  (`compactVoiceLead`) as a documented, cheaper **baseline** for comparison and
  as fallback when no constraints are supplied — but surface its constraint
  violations explicitly instead of silently calling it equivalent. Cost is
  unweighted integer-step L1; charge fuel per voice, candidate pair transition,
  chord transition and emitted note.
- **Motifs:** op list sequential; bound repeats (≤64), sequence segments
  (≤4096), and unknown op rejection; augment factor must be positive rational.
- **Envelopes:** bound attack/decay/release (≤64 units); validate sustain in
  [0,1]; zero durations allowed and handled explicitly.
- **Tracker:** ≤4 tracks, ≤256 rows, explicit cells/cellsFromSegments row-grid
  alignment; reject cells beyond pattern duration, duplicate ids, unknown
  instruments, gate > duration, gate+articulation both supplied.
- **Live windows:** validate `0 <= start < end`, replacement track membership,
  event caps; expose deterministic `eventsDigest` (non-cryptographic FNV-1a
  for trace identity — use project sha256 for revision hashes in production).

## R5. Fixtures to port into Antigravity / SIMON-REPL-002 tests

1. `constrainedVoiceLead` vs exhaustive DFS oracle: 120 seeded cases
   (S=12/19/31, 1–4 voices; 85 feasible/35 infeasible; 0 mismatches) and
   states/cost ≤ stated bounds; >6 voices and >8 candidates/pair rejected.
2. Constraint example C→Am: baseline cost 2 with 1 register violation vs
   constrained cost 10 `[57,60,64]`; baseline-feasible ⇒ equal optimal cost.
3. I–vi–IV–V etude: constrained 17 vs baseline 9 with 2 register violations;
   19-EDO lullaby: constrained 15 vs baseline 14 with 1 violation; infeasible
   progression reports `failedAt`/`reason` with partial movements.
4. Motif differential 14 op sequences (12/19/31 explicit scales), duration/value
   invariants, retrograde²/invert² identities, sequence exact total `7/4` for
   3 occurrences + 2 gaps.
5. Articulation: staccato gate `1/2` exact, marcato gate `3/4` + accent 1.2,
   duration/onset preserved; ADSR boundaries (`1/8→1`, `1/4→0.5`, `9/8→0.25`,
   `3/2→0`) and 60-case differential ≤1e-12.
6. Tracker 4-track/32-row Pulse: 46 events, oracle expansion deep-equal, exact
   `duration=2/1`, explicit 19/12 tuning per event; cellsFromSegments exact row
   grid mapping and off-grid/rest handling.
7. Live replacement clipping policy: left clip, attack-inside drop, end clip,
   beyond-end drop, track isolation, 50 seeded oracle cases; session
   stale/invalid/event-limit atomic rejection, undo/redo branch truncation,
   bounded history, replay digest identity, etude live variant digest
   `9319b5d317ff7897 → 0cf8f55330776465`.
8. Offline WAV deterministic header/stats, explicit tuning changes bytes,
   missing tuning/instrument rejected, 30s bound; pieces digests and trace
   artifacts as committed.

## R6. Genuine dependencies / coordination

Production ownership stays with Antigravity; this lane made no production
edits, merges, or other-worktree writes. Dependencies observed read-only:
- `Segment`/`EventVal` shape and `std.music` explicit-tuning helpers (Round 3
  integration; partially observed as working-tree changes on
  `repl/creative-console` — do not assume those are stable).
- SIMON-REPL-001 transactional session contract and `musical_pattern`
  presentation tag/tuning requirement; live replacement should plug into
  `src/repl/` revisioning, not duplicate session state in core.
- Music R3/R4 integration recommendation in SIMON-REPL-001 receipt
  (`SIMON-REPL-002` candidate). No live Antigravity session was available on
  local intercom during this run; contract + fixtures recorded here and in
  `RECEIPT.md`.

## R7. Explicitly deferred / rejected

- Full DAW/sequencer UI, piano roll, sampler, VST/plugin host, MIDI/notation
  export, audio compression/sample assets.
- Hard real-time Web Audio scheduling, audio-node cancellation, lookahead
  scheduler (graphics lane owns; our live replacement is deterministic finite
  event revisioning and hands off window boundaries to a host scheduler).
- Perceptual/cents-weighted voice-leading cost, arbitrary voice count exact
  search, species-counterpoint rule engines beyond explicit register/leap/order
  constraints; perpetual motion/generator patterns.
- Storing live mutable session/effect state in Simon kernel or language
  syntax; all rendering/session lifecycle stays host/pure-library bounded.

## Acceptance mapping (packet → evidence)

| Packet requirement | Evidence |
|---|---|
| Extend Round 3 phrasing/harmony/voice-leading into compact composable vocabulary | `voices.mjs`, `motifs.mjs`, `articulation.mjs`, `tracker.mjs`, `live.mjs`; FINDINGS M4-2–M4-6 |
| Register-aware voice leading with explicit voice identities and constraints | `VoiceSpec{id,step,min,max,maxLeap}`, `enforceOrder`; constrained progression/voice-led pieces; M4-2 |
| Motif development | `developMotif` ops + `motifSequence`; differential oracle; pieces etude/lullaby; M4-3 |
| Articulation/envelopes | exact gates + ADSR rational evaluator + render path; M4-4 |
| Four-track retro synth/tracker patterns | `createTrackerPattern` max 4 tracks + Pulse piece 32 rows/4 tracks/46 events + WAV; M4-5, M4-7 |
| Live finite-window pattern replacement | `replaceEventWindow` exact policy + transactional `createPatternSession` aligned with SIMON-REPL-001; M4-1, M4-6 |
| Preserve exact rational timing and explicit tuning | all Event/Segment timing Rat; envelope boundaries Rat; explicit tuning required in tracker/events/render; no 12-EDO fallback (19-EDO piece); M4-4–M4-7 |
| Compare simple L1 baseline against constrained algorithms, bound worst-case cost | `compareConstrained`/`constrainedProgression` vs `compactVoiceLead`; costs 2→10, 9→17, 14→15; bound formula/caps in M4-2/R4; bench output |
| 2–3 musically meaningful short pieces with inspectable traces + optional offline WAV; distinguish generated vs auditioned | 3 pieces, committed JSON traces, deterministic gitignored WAVs; stats/digests M4-7; docs explicitly no audition claim |
| Avoid full DAW | bounded pure vocabulary/host render, no DAW/UI/plugin/MIDI; R7 |
| Read previous findings and SIMON-REPL-001 direction; Antigravity owns production; no prod edits/merges/other worktree writes/paid calls/downloads | provenance in RECEIPT/EXPERIMENTS; docs read at pinned SHAs; no production writes |
| Cite sources/licences, executable prototypes, independent reference oracles, measured cost/bounds, limitations, recommendations, compact SHA-bound receipt | `SOURCES.md`, `oracle.mjs`, `music4.test.mjs`, `bench.mjs`, `EXPERIMENTS.md`, `FINDINGS.md`, `RECEIPT.md` |
