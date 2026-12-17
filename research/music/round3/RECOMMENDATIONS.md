# RECOMMENDATIONS — SIMON-MUSIC-003 (handoff to Lucy / Antigravity)

## R1. Add expressive shaping as pure functions over the existing Segment list

Keep the current closed `std.pattern` shapes unchanged:
`EventVal = { kind, step, value }`, `Segment = { value, duration }`. The `value`
field already carries velocity/dynamics, so no new field or core syntax is
needed. Proposed small vocabulary (names illustrative; suggested home is
`std.music`, since these are musical combinators over pattern lists):

```text
meter      = { bar: Rat, phase?: Rat,
               levels?: list<{ grid: Rat, weight: num }>,
               marks?:  list<{ at: Rat, weight: num }> }
scaleCtx   = { root: num, intervals: list<num>, octaveSteps: num,
               degreeWeights?: list<num> }          // degreeWeights required for accents
contour    = list<{ at: Rat, value: num }>          // exact 0/1 endpoints, strictly increasing

music.metric_weight(onset: Rat, meter: meter) -> num
music.metric_accents(pattern: list<Segment>, meter: meter,
                     pickup: Rat, gain: num,
                     scale: scaleCtx?, scaleGain?: num) -> list<Segment>
music.split_phrases(pattern: list<Segment>, breath: Rat,
                    pickup: Rat) -> list<PhraseRecord>
music.shape_phrases(pattern: list<Segment>, breath: Rat,
                    pickup: Rat, contour: contour, amount?: num) -> list<Segment>
music.scale_chord(root: num, intervals: list<num>, octave_steps: num,
                  degree: num, shape?: list<num>) -> list<num>
music.voice_lead(from: list<num>, to: list<num>) -> { cost: num, to: list<num> }
music.compact_voice_lead(prev: list<num>, target: list<num>,
                         octave_steps: num) -> { cost: num, to: list<num> }
music.voice_lead_progression(entries: list<{ degree, duration, shape? }>,
                             root, intervals, octave_steps, shape?) -> Progression
```

`Progression` contains exact `spans` (`onset`, `duration`, `degree`, `chord`,
`pcs`), `voices` (`steps` + per-voice `pattern` of Segments), `movements`,
`totalCost`, `totalDuration`. If Simon's closed-record type system makes a
rich return record awkward, split into smaller pure functions (`progression_spans`,
`voice_lead_steps`) — the data is already flat and finite.

## R2. Preserve exact timing and existing pattern semantics

`accentSegments` and `shapePhrases` **only** transform note `value`; they must
never change `onsets`, `duration`, `step`, `kind`, or rest `value=0`. Carry
this as an invariant test in any implementation: compare exact `[n,d]` timing
and steps before/after both operations. `splitPhrases` returns exact rational
phrase addresses and original segment indices for host highlighting; boundary
rests remain in the original pattern. No float time is introduced; `value`
interpolation is a finite float (consistent with `EventVal.value: num`).

## R3. Explicit context everywhere; no 12-EDO defaults

`octaveSteps` and `intervals` are required for every scale/chord/degree helper;
use the already-adopted `music.scale_degree_edo` convention (0-based ascending
offsets within one octave). No MIDI number, fixed major scale, or 12-tone
assumption appears in any new function. Metric meters are explicit exact
rational data (levels and/or marks) rather than a built-in genre table.
Tuning remains a render-time context only (`music.cents_of_edo`,
`music.just_ratio`, `music.step_to_hz_edo`); changing tuning never changes
pattern values/timing. Document the defaults that remain (`gain` 0.25,
`scaleGain` 0.1 when `scale` is supplied, triad shape `[0,2,4]`, amount 1) and
keep them data-overridable.

## R4. Boundedness and fuel policy for SIMON-005 integration

- `voiceLead` is exact in O(v log v) (sorted matching; no factorial) and can
  serve arbitrary voice counts on L1 step cost.
- `compactVoiceLead` currently does exact bounded permutation search **≤ 6
  voices** (at most 720 unique pitch-class permutations); reject >6 with a
  clear boundedness error rather than silently approximating. If larger forces
  are needed, a bounded Hungarian/DP route or explicit cap is a follow-up.
- Charge fuel per segment (accents/phrases), per rational operation, per
  transition/assignment attempted, and per emitted note segment; enforce
  `maxListLength` on phrase/progression/voice outputs. Our prototype's local
  timings (64-segment accent 0.109 ms, 8-chord 3-voice progression 0.064 ms)
  are orders of magnitude inside musical budgets, but actual Simon fuel counts
  must be measured in the implementation.

## R5. Integration fixtures to carry into Antigravity / SIMON-005 tests

1. Metric weights in 4/4 at `0`, `1/2`, `1/4`, `1/8` → `6.5, 3.5, 1.5, 0.5`;
   `1/3` → `0`; cyclic `5/4 == 1/4`, negative `-3/4 == 1/4`; phase and additive
   7/8 marks.
2. Accent pass preserves exact timing/steps/kinds, rest `value=0`, `gain=0`
   identity; time scaling (×2) preserves velocities identically.
3. Scale-degree roundtrip −8…20 in 12/19/31-EDO; chromatic note gets zero
   degree bonus; octave transposition `+S` preserves accent velocity; cents
   rendered under 12/19/31-EDO + just-5limit do not mutate pattern.
4. Breath split: short rest internal, `>= breath` splits, pickup offsets exact,
   leading/trailing rests produce no empty phrases; phrase contour endpoints,
   rest preservation, `amount=0` identity, accent/phrase composition timing.
5. Scale chords/degrees for 12-EDO major, 19-EDO diatonic, 31-EDO diatonic;
   progression spans exact rational onsets/durations/total.
6. `voiceLead` vs brute-force permutation min (seeded 150 pairs, 1–5 voices),
   transposition/reflection/scaling laws.
7. `compactVoiceLead` C major → A minor cost 2 → `[60,64,69]`; tie prefers
   lower octave; independent brute force check; ≤6 voice bound rejects 7.
8. I–vi–IV–V progression: exact timing, movement costs `[0,2,1,6]` total 9 vs
   naive 43; every voice step in span chord pcs; 19-EDO analog total 14.

## R6. Coordinate with Antigravity on genuine dependencies only

The only genuine dependency observed is the live closed Segment/EventVal shape
(`value` dynamic field) and the existing explicit-tuning helpers
(`music.scale_degree_edo`, `music.cents_of_edo` / `just_ratio`). No production
files, tests, docs, or other worktrees were edited; this lane stayed under
`research/music/round3/`. No Antigravity peer session was present on local
intercom when checked this run, so the interface contract is recorded here and
in `RECEIPT.md` for Lucy to route; an implementing agent should preserve the
`value` field and exact timing invariants above. No other cross-lane dependency
was needed (rational/tuning helpers reused from this lane's Round 2 code).

## R7. Explicitly deferred / not recommended now

- Articulation semantics that alter durations (staccato/legato/slur shortening)
  or notation export (ABC/MIDI/MusicXML).
- Weighted/perceptual voice-leading costs in cents, voice-range constraints,
  species-counterpoint rule checking (parallel fifths, etc.), chord naming /
  harmonic-function analysis.
- Built-in meter/style tables or automatic beat inference; non-octave period
  scales; automatic modulation/chromatic chord borrowing (callers can pass a
  different scale or explicit shape).
- Audio synthesis, playback scheduling, and any listening claim; Fretpress.

## Acceptance mapping (packet → evidence)

| Packet requirement | Evidence |
|---|---|
| High priority scale-aware metric accents, phrasing, harmonic movement, economical voice leading | `music3.mjs`; FINDINGS M3-2–M3-6; 15/15 tests |
| Preserve exact timing | `accentSegments`/`shapePhrases` timing assertions; demo check `timing preserved: true`; exact Rat spans/trace |
| Explicit tuning contexts; do not assume 12-EDO | all scale/chord helpers take explicit `intervals`+`S`; 12/19/31-EDO + just-5limit demo/tests; `metric` explicit data |
| Existing segment/pattern semantics | core uses current `EventVal{kind,step,value}`/`Segment`/`TimedEvent` shapes; compatibility test; provenance hashes |
| Executable examples and musically meaningful demonstrations | `example.mjs`: two-phrase accented melody, I–vi–IV–V voice-led accompaniment (9 vs 43), 19-EDO analog, tuning table, deterministic `example_trace.json` |
| MIT-compatible provenance | original code; reuse of this lane's Round 2 helpers; no third-party/GPL/AGPL code; zero runtime deps |
| Tests, measured evidence | `music3.test.mjs` 15/15; `bench.mjs` local medians; `EXPERIMENTS.md` |
| Limitations, recommendations, commit/push, reproducible commands | FINDINGS limitations, RECOMMENDATIONS, RECEIPT, commands in EXPERIMENTS |
| Coordinate with Antigravity on genuine dependencies | R6 above; no live peer session during run; contract documented |
