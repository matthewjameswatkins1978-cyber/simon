# FINDINGS — SIMON-MUSIC-003 (Round 3)

Labels: **[E]** established · **[X]** experimental (this lane, executed) ·
**[H]** hypothesis · **[S]** speculation. Sources: Round 1/2 this lane
(`../FINDINGS.md`, `../round2/FINDINGS.md`), the SIMON-005 integration register
and live `std.pattern` / `std.music` contract read read-only at the pinned
provenance in `RECEIPT.md`.

## M3-1. The current Segment contract already carries expressive dynamics

**[E]** The live `std.pattern` contract observed this round is
`EventVal = { kind: "note"|"rest", step: int, value: finite num }`,
`Segment = { value: EventVal, duration: Rat }`,
`TimedEvent = { onset: Rat, duration: Rat, value: EventVal }`; rests use
`step=0, value=0`, notes from `pattern.euclid` use `value=1`. **[X]** That
`value` field is a ready-made dynamics/velocity channel: metric accents and
phrase contours can be expressed as pure `value` transformations without
changing the closed record type, adding a field, moving a single onset, or
touching tuning. All 15 tests assert exact timing preservation; `example.mjs`
prints `timing preserved ...: true`.

**[H]** This is the minimal integration path for expressive phrasing in
SIMON-005: no new Segment field, no core syntax change, and no host coupling.

## M3-2. Metric accent is exact and decidable over rational beat positions

**[X]** A meter is explicit exact-rational data: bar length, optional phase,
levels `{grid, weight}` (a level contributes when the bar-relative onset is an
exact integer multiple of `grid`), and optional exact cyclic marks. Representative
4/4 weights (bar=1/1, levels 1, 1/2, 1/4, 1/8 with weights 3, 2, 1, 0.5, ceiling
6.5): downbeat 6.5, half-bar 3.5, beat 1.5, eighth offbeat 0.5, and a triplet
position `1/3` exactly 0 (not on the grid). Cyclic bars and negative pickups are
exact: onset `-3/4` has the same weight as `1/4`; additive 7/8 grouping is
expressible with marks at `0, 2/8, 4/8` (2.5/1.5/1.5 at those positions).

**[X]** `accentSegments` multiplies each note's existing `value` by a finite
positive factor `1 + gain * (w / ceiling) + scaleGain * scaleNorm`, leaves
rests exactly `0`, and preserves durations/steps/kinds; `gain=0, scaleGain=0`
reproduces the original values exactly. Scaling all durations and the meter by
the same rational factor preserves accent velocities exactly (tested ×2).

## M3-3. Scale-aware accent is tuning-independent and parameterised by explicit S

**[X]** Scale degree mapping uses explicit `(root, intervals, octaveSteps S)`;
no function assumes 12-EDO. `scaleDegreeStep` / `degreeOfStep` round-trip
degrees −8…20 in 12-EDO major and 19/31-EDO diatonic approximations; chromatic
steps return `null` (no degree bonus). `degreeWeights` is a caller-supplied
explicit list per scale degree (e.g. tonic 1, mediant 0.45, dominant 0.7 in
the demo); there is no hidden 12-EDO scale. Octave transposition by `+S` leaves
the scale bonus unchanged, and computing cents in 12/19/31-EDO and just-5limit
never changes the pattern's values or timing (tested).

**[X]** In the demo, a 4/4 melody's accented velocities range from 1.1169
(eighth offbeat, weak degree) to 1.55 (downbeat tonic), while the generated
trace retains exact `[n,d]` onset/duration pairs.

## M3-4. Breath phrases and dynamic contours compose exactly with accents

**[X]** A phrase is delimited by a rest whose duration is `>= breath` (explicit
positive rational threshold). `splitPhrases` returns phrase records with exact
rational `start`, `end`, `duration`, event copies and original segment indices;
a short rest stays internal (`1/16 < 1/8`), boundary rests are excluded,
leading/trailing rests never create empty phrases, and pickup shifts all
phrase addresses exactly. Demo melody splits into two phrases `[0..7/8]` and
`[1..2]`.

**[X]** `shapePhrases` applies a caller-supplied piecewise-linear contour over
exact rational phrase progress (breakpoints required at exact `0/1` and `1/1`,
`amount` in `[0,1]`). It changes only note `value`; rests stay `0`; timing,
steps and kinds are unchanged; `amount=0` is an exact identity; accents and
phrase contour compose commutatively up to floating rounding (`<1e-12`,
tested both orders).

**Limitation [H]:** phrasing is dynamics + grouping only. Articulation
(staccato/legato/breath shortening) would alter duration or require a new
field; those were deliberately excluded to preserve exact timing and the
existing closed Segment shape.

## M3-5. Harmonic movement and scale chords work in any explicit EDO scale

**[X]** `scaleChordSteps(root, intervals, S, degree, shape)` stacks explicit
scale degrees (`shape` defaults to tertian `[0,2,4]`, strictly ascending).
Verified chords: 12-EDO major root 60 degree 0 → `[60,64,67]`, degree 4 →
`[67,71,74]`, degree 5 → `[69,72,76]`; 19-EDO diatonic degree 0 → `[0,6,11]`;
31-EDO diatonic degree 0 → `[0,9,16]`; every tone of 4-note shapes `[0,2,4,6]`
round-trips to its exact requested degree in all three contexts, including
negative degrees.

**[X]** `buildProgression` lays out entries `{degree, duration, shape?}` with
exact rational prefix-sum onsets and total duration (I–vi–IV–V at 1/2 each →
onsets `0, 1/2, 1, 3/2`, total `2/1`); zero/negative durations reject.

## M3-6. Voice leading: direct L1 assignment is exact and much cheaper than factorial search

**[X]** For unweighted absolute step distance on the integer line, sorting the
two chords and matching in order is optimal (uncrossing). Implemented as
`voiceLead` (O(v log v)); tested against brute-force permutations on 150
seeded random pairs (1–5 voices) with 0 mismatches, plus transposition,
reflection and positive-scaling cost laws (invariant, invariant, linear).
3 voices cost 0.36 µs/op; 6 voices 0.53 µs/op (local medians).

**[X]** For octave-adaptive compact voicing (`compactVoiceLead`), target
pitch classes are assigned to previous voice positions and each placed in its
nearest octave (ties prefer lower), with deterministic lexicographic tie-break.
Tested against an independent brute-force permutation × octave-shift search on
120 seeded cases (12/19/31-EDO; 1–4 voices) with 0 mismatches. Example: C major
`[60,64,67]` → A minor `[69,72,76]` reduces to `[60,64,69]` cost **2** (C and E
common tones held). Search is bounded to 6 voices (≤720 unique permutations;
3 voices 6 permutations = 5.54 µs/op; 6 voices 720 = 0.37 ms/op; 7 voices
rejected).

**[X]** `voiceLeadProgression` chains compact transitions and emits per-voice
`Segment` patterns with spans' exact durations. For I–vi–IV–V in 12-EDO
(root 60, major, shape `[0,2,4]`): movement costs `[0,2,1,6]`, total **9**
step-units vs naive close-position **43**; all emitted steps belong to their
span's chord pitch classes; exact timing matches the progression. Same degrees
in 19-EDO diatonic (S=19, root 0) produce costs `[0,3,2,9]` total 14 with no
12-EDO assumption.

**Limitations [H]:** the cost is unweighted integer-step L1, not cents,
perceptual dissonance, or species-counterpoint rules (parallel fifths etc. are
not checked). Bounded exact octave search applies to ≤6 voices; larger forces
would need a bounded approximation or explicit rejection.

## M3-7. Integration surface and cost

**[X]** The prototype is zero-dependency ESM; `core.mjs` and `music3.mjs`
import only this lane's Round 2 rational/tuning helpers; `example.mjs` and
`bench.mjs` use Node built-ins only. Measured local medians (Node v24.19.0,
win32/x64): accent/scale over 64 segments 0.109 ms; split phrases 64 segments
0.017 ms; shape phrases 0.048 ms; voice-led 8-chord progression (3 voices)
0.064 ms; metric weight 2.48 µs. Costs are research-prototype JS timings, not
Simon fuel-metered costs.

**[H]** Recommended integration is a small pure-library surface over existing
`std.pattern` / `std.music` records (see RECOMMENDATIONS.md); no production
files were touched by this lane.
