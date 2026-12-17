# RECOMMENDATIONS — SIMON-MUSIC-002 (handoff to Lucy / Antigravity)

## R1. Adopt the segment contract for the music library (proposal, not core change)

```text
Rat     = { n: num, d: num }              // canonical, d > 0, safe integers (Simon-P)
SegVal  = { kind: "rest" } | { kind: "note", step: num }   // tagging is the music extension
Segment = { value: SegVal, duration: Rat }                  // duration > 0 always
Pattern = list<Segment>                                     // finite only
```

Rationale: `hold(v, rat(n,d))` / `v @ dur` stay fully generic in core (no magic
rest/pitch in syntax); the *music library* wraps values in tagged records.
A `num`-only sentinel for rest (e.g. −1) is rejected: it is a magic value,
collides with legitimate negative steps (low pitches), and fails the
syntax-delta's own "no magic rests" rule. **[X]** Fixtures: `segments.test.mjs`.

## R2. Library verbs (pure, segment-level; onsets derived afterwards)

`totalDuration`, `onsets(pattern[, pickup])` (prefix sums; pickup may be
negative), `rotate(k)`, `reverse`, `transpose(k)`, `invert(axis)`,
`euclid(k, n, total, steps[])` (steps.length == k enforced; k=0 = silence),
`withPitches(steps)`, `queryWindow(start, end)` half-open with clipping flags,
`stack` (merge traces sorted by onset). All preserve total duration except
`stack` (union). **[X]** tested. Fuel: charge per segment + per rational op;
overflow = conservative rejection, never wraparound (cross-checked 1800 cases
vs math-lane BigInt oracle).

## R3. Tuning is always explicit context — and scale degree takes (scale, S)

No default tuning anywhere in the vocabulary. `wrapStep(step, S)`,
`centsOf(step, tuning)`, `ratioOf(step, tuning)` (exact for just; `null` for
irrational EDO steps), `stepFromDegree(degree, scaleSteps, S)` /
`degreeOfStep(...)`. Any helper whose name implies "scale degree" or "pitch
class" must take S (and scale offsets) as parameters. 12-EDO/MIDI is a codec
choice at the host boundary, never the definition of pitch. **[X]**

## R4. One trace format for graphics/animation consumption

`toTrace(events, tuning)` → JSON-safe records
`{onset:[n,d], dur:[n,d], kind, step?, pc?, octave?, cents?}`.
Same trace drives audio events and animation keyframes; graphics lane needs
only `onset/dur/kind` (cents/step optional). No floats in onsets — exact
alignment is checkable by construction. **[X]**

## R5. Fixtures for Antigravity / SIMON-004 integration tests

Carry these exact cases into the implementation test suite:
1. `1/3+1/3+1/3 = 1/1` exact; denominator-0 and non-integer rejection; overflow rejection.
2. Zero-hit Euclidean → all rests, duration preserved, zero `note` events.
3. Rotate/reverse: (value,duration) multiset invariant; total invariant; onsets change.
4. Pickup −1/4: first onset exactly −1/4; half-open window excludes boundary-touching events; clipping flagged.
5. 3:4 stacks coincide exactly at 0 and at cycle end (excluded by half-open end).
6. Degree roundtrips in 12/19/31-EDO scales; degree 7 (12-major) = step 12.
7. Just ratios: step7=3/2, step19=3/1, step14=9/4; EDO ratio null off-octave.
8. Rotation does not change per-step cents in any tuning (no confounding).

## R6. Deferred (explicitly not proposed now)

PLR/pc-set/voice-leading as language features (Round 1 evidence only; synthesis
memo already scopes them to 12-EDO and defers voice leading pending caps/use
case). Audio synthesis semantics. Fretpress. Notation export beyond the ABC
demonstration artifact.

## Acceptance mapping (packet → evidence)

| Packet requirement | Evidence |
|---|---|
| Finite typed `{value,duration}` segments; explicit rests/steps/tuning | `segments.mjs`, FINDINGS M2-1 |
| Exact prefix-sum onsets; rotate/reverse w/ duration travel | tests 3–5 |
| Transpose/invert; rest/pickup/window semantics | tests 5, 9, 13 |
| 12/19/31-EDO + just octave wrapping; degree-bias correction | tests 10–12 |
| Convincing phrase + polyrhythm + transformed variation; one trace | `example.mjs`, `phrase.abc` |
| Zero hits, Euclidean, transform-only, duration invariant, boundaries, group laws, tunings | tests 6–12 |
| Independent rational impl (math oracle unavailable) | FINDINGS + EXPERIMENTS cross-check 1800/1800 |
| Optional artifact, no listening claim | `phrase.abc` committed; `phrase.wav` regenerated on run, **not auditioned** |
