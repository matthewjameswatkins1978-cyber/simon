# FINDINGS — SIMON-MUSIC-002

Labels: **[E]** established · **[X]** experimental (this lane, executed) ·
**[H]** hypothesis · **[S]** speculation. Sources: Round 1 lane (`../FINDINGS.md`,
`../SOURCES.md`); Simon-P syntax delta + foundation packet read at pinned SHAs
(`06430bf…`, `e164c4b…`, via `git show`, see RECEIPT.md provenance).

## M2-1. The segment contract works exactly as Simon-P proposes — with one music-specific extension

**[X]** `Rat = {n,d}` canonical records (safe ints, d>0, gcd-normalised, 0 = 0/1),
`Segment = {value, duration}` with strictly positive duration, onsets by exact
prefix sum, transforms applied to segments *before* onset calculation. All
Round 1 mechanisms (Euclidean, polyrhythm, canon-by-delay, transforms) re-express
cleanly in this finite, list-based form — no streams, no query machinery needed
for finite patterns. **[E]** This matches the syntax-delta proposal verbatim
(`hold(v, rat(n,d))`, `@`, non-associative, no magic pitch/rest).

**Extension required for music:** Simon-P's `Segment.value: num` cannot
distinguish a rest from a pitch without a sentinel ("magic rest" — explicitly
excluded by the proposal). **[X]** This lane uses explicit tagged values
`{kind:'rest'} | {kind:'note', step}` inside the segment. Recommendation (§R):
music library segments carry a tagged/shaped value record; `hold` stays generic.

## M2-2. Duration travels with value — verified semantically and mechanically

**[X]** Rotate/reverse permute whole segments; the multiset of (value,duration)
pairs is invariant (tested), total duration invariant (tested), while onsets
genuinely change. This is the correct musical semantics: reversing a motif with
uneven durations `[57@1/8, R@1/8, 60@1/4, 64@1/2]` yields `64@1/2` first —
the long note leads. (Contrast with event-list retrograde, which mirrors
onsets; for segment lists the two coincide only for palindromic durations.)

## M2-3. Zero hits is defined silence, not an error

**[X]** `euclidSegments(0, n,total,[])` → all-rest segments, total duration
preserved, zero pitched events. Musical meaning: a rhythm with no attacks is a
valid finite pattern (a held silence / tacet bar). Fixture asserted.

## M2-4. One rhythm drives note/rest decisions; tuning never confounds transforms

**[X]** `euclidSegments(k,n,total,steps)` assigns steps to hits in order, rests
elsewhere. Rotating the resulting segments changes onsets only: pitch multiset
invariant, and per-step rendered cents identical under 12-EDO, 19-EDO and
just-12 before/after rotation (tested). Transforms act on steps; tunings map
steps→cents at trace/render time. This separation is what lets graphics consume
the *same* onset trace `[n,d]` pairs while music renders pitch (see trace JSON
in EXPERIMENTS.md) — one authoritative timed pattern, three renderings.

## M2-5. Scale-degree bias corrected

**[E]** The risk: interfaces that bake "degree = semitones/12" or a fixed major
scale into pitch helpers silently assume 12-EDO.
**[X]** `stepFromDegree(degree, scaleSteps, S)` / `degreeOfStep(step, scaleSteps, S)`
parameterise both the scale (offsets within the octave) and steps-per-octave;
roundtrip-tested for degrees −8…20 in 12-EDO major, a 19-EDO heptatonic scale,
and a 31-EDO heptatonic scale. Degree 7 in 12-EDO major wraps to step 12
(octave) as expected. Any Simon-P music vocabulary should take `(scale, S)` as
explicit context — never defaults smuggled from 12-EDO.

## M2-6. Octave wrapping and exact ratios across tunings

**[X]** `wrapStep` correct in 12/19/31-EDO incl. negative steps (step −1 →
pc 11, octave −1); cents increase by exactly 1200 per octave-step in all EDOs.
Just-12 ratios are exact rationals (`ratioOf(7)=3/2`, compound `19→3/1`,
`14→9/4` after reduction — a bug Round 2 testing caught and fixed); EDO ratios
are `null` except at octaves (irrational), which is the honest answer.

## M2-7. Pickup and window semantics are decidable

**[X]** Negative pickup start (`onsets(p, rat(-1,4))`) yields exact negative
onsets; half-open window query `[start,end)` excludes events ending exactly at
`start` and starting exactly at `end`, and flags clipped events crossing either
boundary. These are the exact policies the synthesis memo asks the lanes to
define (pickup/window boundary) — fixtures pin them.

## Rational arithmetic: independent impl cross-checked vs math lane oracle

**[X]** Rat ops here use checked safe-integer arithmetic with conservative
overflow *rejection* (RangeError), never silent wraparound. Cross-checked
against the mathematics lane's BigInt oracle (`research/mathematics/prototypes/
rational.mjs`, Round 1, at its fetched origin head — their Round 2 oracle was
not yet published when this lane ran): **1800 seeded comparisons (normalise,
add, subtract, multiply, equality, order), 0 mismatches**. Procedure and seed
in EXPERIMENTS.md; cross-check harness was temporary and is not committed.
When SIMON-MATH-002 publishes, re-running that comparison against their
bounded-safe-int reference is a 10-minute follow-up.

## Musical demonstration [X]

`example.mjs` builds: (1) a 2-cycle phrase — E(5,8) rhythm over A-minor
pentatonic steps `[57,60,62,64,67]`, then free second cycle with a notated
rest; (2) a transformed variation (reverse+invert cycle 1 about step 62,
transpose cycle 2 by −5); (3) a 3:4 polyrhythm merged trace. Identical steps
rendered in 12-EDO, 19-EDO, 31-EDO and just-12 (cents printed). Artifacts:
`phrase.abc` (committed, generated ABC notation) and `phrase.wav`
(282,284 bytes, sine plucks, regenerated by the example; **not auditioned by
the agent** — no listening claim is made).

## What Round 2 did not do (explicit scope limits)

No PLR/pc-set/voice-leading re-derivation (Round 1 evidence stands; packet puts
them after essentials). No synthesis semantics in-language. No Fretpress.
No claims about the SIMON-004 implementation's current behaviour (under repair
by Antigravity; pinned revision inspected only for interface proposals).
