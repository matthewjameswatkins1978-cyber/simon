# FINDINGS — SIMON-MUSIC-004 (Round 4)

Labels: **[E]** established · **[X]** experimental (this lane, executed) ·
**[H]** hypothesis · **[S]** speculation. Packet: SIMON-MUSIC-004 (Lucy / Matthew).
Prior rounds 1–3 in this lane and SIMON-REPL-001 direction were read read-only
(provenance in `RECEIPT.md` / `EXPERIMENTS.md`).

## M4-1. Alignment with SIMON-REPL-001 transactional session direction

**[E]** SIMON-REPL-001 (`repl/transactional-sessions`, docs at `8b5d984`)
establishes: transactional candidate validation before commit; failed edits
leave the prior valid revision unchanged; stale revisions rejected; undo/redo
restore snapshots **without replaying historical host effects**; divergent
edits truncate redo; bounded session limits; explicit tagged presentation
(`kind: "musical_pattern"` with `tuning`) with anti-accidental-rendering.
**[X]** Round 4's `live.mjs` mirrors that contract on finite event timelines:
pure `replaceEventWindow`, revision-bound `preview/submit/undo/redo`, stale
rejection, atomic invalid-edit rejection, bounded history/events, deterministic
log replay, no host effects. `example.mjs` demonstrates swapping bar 2 of the
etude's lead track while harmony and bar 1 stay byte-identical; replay matches
the live digest after undo/redo.

**[H]** Production integration should keep the pure window-replacement function
in a library and the revision/session lifecycle in `src/repl/` / host, not in
core language syntax.

## M4-2. Register-aware voice leading with explicit identities and constraints

**[X]** Voices are explicit records `{ id, step, min, max, maxLeap? }`; identities
persist across every chord transition. Constraints: per-voice register and
optional maximum leap, plus optional strict ascending order (`enforceOrder`).
Pitch math is integer steps in an explicit `S`-EDO scale (tuning-independent).

**[X]** Exact bounded DP over target-tone bitmasks (2^v states; with order, at
most `v*C` last-step variants per layer; `C <= 8` candidates per voice/tone
pair enforced by cap; `v <= 6`). Conservative worst-case transition bound
`v² · C² · 2^(v-1)` with order (or `v · C · 2^(v-1)` without); cost per
transition bounded by `Σ min(maxLeap_i, registerSpan_i)`.

**[X]** Differential tests against an independent exhaustive DFS oracle:
**120 seeded cases** (40 × S=12/19/31, 1–4 voices, random registers/leaps/
order) → **85 feasible / 35 infeasible, 0 mismatches**, max actual transitions
236, **0 bound violations**; baseline-feasible property over 40 seeded loose
cases → constrained cost always equals unconstrained baseline optimum.

**[X]** Baseline vs constrained (simple unconstrained L1 `compactVoiceLead`):
- Single C-major → A-minor transition with registers/leaps/order: baseline cost
  **2** but **1 register violation** (`soprano 69 > max 68`); constrained
  feasible cost **10**, states **6 ≤ worstTransitions 36**, cost **≤ bound 10**,
  output `[57,60,64]`.
- Piece 1 I–vi–IV–V: baseline cost **9** with **2 register violations**;
  constrained cost **17**, total states **20 ≤ bound 144**, cost **≤ bound 40**,
  voicings `[60,64,67] → [57,60,64] → [57,60,65] → [59,62,67]`.
- Piece 3 (19-EDO diatonic) I–vi–IV–V: baseline cost **14** with **1 register
  violation**; constrained cost **15**, voicings
  `[0,6,11] → [0,6,14] → [0,8,14] → [-2,3,11]`.

**Negative/honest result [X]:** on the tiny 3-voice single transition, the
unvalidated exhaustive DFS oracle measured 1.64 µs/op vs constrained DP
7.27 µs/op (validation/candidate setup dominates at this size). DP's value is
the explicit bound and 6-voice feasibility (6-voice constrained 0.071 ms/op);
range cap refuses >8 candidates/pair (e.g. 101-candidate range refused) and
voices >6 are refused rather than silently weakened.

## M4-3. Composability: motif development

**[X]** Sequential ops over finite Segment patterns: transpose, invert,
retrograde, augment (exact rational time scale), rotate, and diatonic shift in
an explicit `(root, intervals, octaveSteps)` scale. Differential against an
independent naive op oracle (14 base×ops combinations, 0 mismatches); duration/
value invariants, retrograde²/invert² identities, diatonic shift by scale
length equals transpose by `S`; chromatic step rejects `NOT_IN_SCALE`.
`motifSequence` concatenates variants/repeats with exact rational gap, bounded
repeats (≤64) and segments (≤4096). Demo motifs: etude 12-EDO diatonic shift
+ retrograde; lullaby 19-EDO diatonic shift + retrograde.

## M4-4. Articulation and exact-rational ADSR envelopes

**[X]** Articulation presets (`legato/tenuto/staccato/staccatissimo/marcato`)
and custom `{gate: Rat, accent: num}` produce exact rational gate
`duration × gateFraction` (0 < gate ≤ 1) and velocity accent; notated duration,
onset and step are preserved (only gate/velocity change). `segmentsToEvents`
maps Round3 Segment patterns to performance events (rests skipped, exact
prefix onsets, explicit tuning/instrument).

**[X]** Envelopes are `{attack, decay, sustain, release}` with exact rational
times and sustain in [0,1]; `envelopeValueAt` compares exact rational offsets
to attack/decay/gate/release boundaries; `envelopeTotalDuration = gate +
release`. Differential vs independent oracle over 60 seeded envelopes/times
(0 mismatches, all values finite in [0,1]); `envelopeValueSeconds` agrees with
the rational evaluator within 1e-12 and is the render-only float path.
Boundary examples verified: `t=1/8`→1, `t=1/4`→sustain 0.5, under gate→0.5,
`t=9/8` midway release→0.25, `t=3/2`→0. Zero-duration attack/decay/release
handled explicitly.

## M4-5. Four-track retro synth/tracker patterns

**[X]** `createTrackerPattern({rows, rowDuration, instruments, tracks})`:
finite ≤4 named tracks, rows ≤256, exact rational `rowDuration`, per-track
explicit instrument and explicit tuning context (no default 12-EDO), cells
`{step, velocity?, duration?, gate? | articulation?}`; events have exact
rational onset `row × rowDuration`, duration, gate; cells must fit within the
pattern duration. `cellsFromSegments` composes Round3 Segment patterns into
tracker cells, enforcing exact row-grid onset alignment and carrying exact
durations/gates/velocities. Independent row/track expansion oracle agrees on
tracker events.

Piece 2 **"Glass '78 Pulse"**: 32 rows at 1/16 (`duration=2/1`), 4 tracks
(`lead` pulse, `bass` triangle, `arp` saw driven by constrained voicings,
`perc` noise), **46 events** exact, explicit 12-EDO instrument/tuning per cell.

## M4-6. Live finite-window pattern replacement

**[X]** `replaceEventWindow(events, {start, end, tracks?, replacement})` uses
half-open exact rational windows and an explicit clipping policy: pre-window
attacks are clipped to end at `start` (gate clipped too); attacks inside
`[start,end)` are removed (no attack-less late fragments); events ending at/
before `start` or starting at/after `end` untouched; replacement events have
relative onsets shifted by `start` and clipped to `end`; optional track filter
isolates edits and rejects replacement events outside selected tracks.
Differential test vs independent naive full-recompute oracle: **50 seeded
windows** with clipping/filtering, 0 mismatches.

**[X]** `createPatternSession(initialEvents, {duration, maxHistory, maxEvents})`
implements the SIMON-REPL-001 transactional guarantees: preview does not
mutate; stale `baseRevision` → `STALE_REVISION`; invalid edit or event-limit
excess → atomic rejection with unchanged revision/digest; commit increments
revision and appends snapshot, truncates redo after divergent edit; undo/redo
restore snapshots and increment revision; history snapshot count bounded
(`maxHistory+1`); `replayPatternSession` from the committed operations log
reproduces the exact final digest/events. Demo live swap: etude digest
`9319b5d317ff7897` → variant `0cf8f55330776465`; undo restores
`9319b5d317ff7897`; redo restores variant; replay matches live; harmony/bass/
alto/soprano events and pre-window lead events unchanged.

## M4-7. Three inspectable pieces and offline WAV (generated, not auditioned)

**[X]** Deterministic traces (exact rational `[n,d]` pairs, explicit tuning,
JSON-safe) and WAV sizes/stats observed:

| Piece | Tuning | Duration | Events | Trace digest | Trace bytes (sha256 prefix) | WAV bytes / seconds / peak / rms |
|---|---|---|---|---|---|---|
| Glass 78 — Constrained Etude | 12-EDO | 2/1 | 22 | `9319b5d317ff7897` | 10,451 (`f5717269…`) | 183,794 / 4.167s / 0.8770 / 0.1710 |
| Glass '78 Pulse (4-track tracker) | 12-EDO | 2/1 | 46 | `907ef03d55c16eb8` | 18,016 (`8efc9e81…`) | 179,202 / 4.063s / 0.6795 / 0.1432 |
| Nineteen Lullaby | 19-EDO | 2/1 | 22 | `03ea033469ae4b0e` | 10,007 (`92796f35…`) | 183,794 / 4.167s / 0.6418 / 0.1605 |

Artifacts `artifacts/<piece>.json` are committed; WAV files are regenerated
locally (gitignored, deterministic across runs) and **never auditioned by the
agent** — no listening or aesthetic audio quality claim is made. All three
pieces use explicit tuning per event; piece 3 uses 19-EDO with a 19-EDO diatonic
scale and no 12-EDO fallback.

## M4-8. Cost/bounds (local medians, Node v24.19.0) and limits

**[X]** Representative microbenchmarks (details in `EXPERIMENTS.md`; latest
observed run): constrained voice leading 3v 6.65 µs/op, 6v 0.055 ms/op;
progression 4 chords 3v 0.063 ms; motif 3 ops on 64 segments 0.035 ms; tracker
64 rows ×4 tracks 0.127 ms; live window replacement 100 events 0.120 ms;
session preview+submit 1.03 ms; WAV render etude 122 ms. These are
research-prototype JS timings, not Simon fuel counts; fuel/alloc metering
remains for production.

**Scope limits:** not a DAW (no full sequencer host, plugin/sample engine, MIDI
export or notation). Live replacement is finite event-window revisioning, not
real-time audio node cancellation/scheduling (graphics lane). Voice-leading
cost is unweighted integer-step L1; no perceptual/cents cost, no counterpoint
rule checker beyond explicit constraints. Tracker tracks are bounded cells
(4 tracks/256 rows); no sample loading/compression. Offline WAV is a simple
deterministic retro wave mix (pulse/saw/triangle/sine/noise + linear ADSR).
