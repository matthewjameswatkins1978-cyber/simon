# RECOMMENDATIONS — SIMON-MUSIC-001 (Round 1 shortlist)

Ranked by (expressive power × evidence) ÷ (cost + licence/maintenance risk).
Labels: **[E]** established · **[X]** experimental here · **[H]** hypothesis · **[S]** speculation.

## Ranked mechanisms

| Rank | Mechanism | Simplicity | Expressive power | AI programmability | Performance [X] | Interop | Licence | Maintainability |
|---|---|---|---|---|---|---|---|---|
| 1 | Integer pitch **step** + steps-per-octave context; temperament as rendering codec (F1) | High — ints only | High — any tuning incl. microtonal | High — checkable integer arithmetic | ~free (codec 0.08µs) | MIDI = S=12 special case | Clean (own code) | High |
| 2 | **Exact rational time** + pattern **query over windows**; polymeter via cycle≠1 (F2) | Medium — gcd rationals / tick grids | High — polyrhythm, polymeter, swing, triplets exact | High — alignment decidable, no float drift | add 0.19µs; query µs-scale | Tidal/Strudel *data* compatible; code not reusable | Clean (reimplemented; GPL/AGPL respected) | Medium–high |
| 3 | **Transformations as values**: affine TnI on steps, retrograde, inversion, canon (F3) | High — `x→ax+b`, list maps | High — whole-pattern musical verbs | High — composable pure functions fit `map_ctx` | O(events) | Concepts universal in theory/lit | Clean | High |
| 4 | **PLR triad operations** (F4) | High — 3 ops on (root, mode) | Medium–high within triadic music | High — tiny op table | negligible | Standard theory vocabulary | Clean | High (Z12-scoped; label it) |
| 5 | **Euclidean rhythms** E(k,n) (F5) | High — one O(n) function | Medium — rhythm generation + explanation | High — two integers in, pattern out | O(n), µs | String grids match drum-machine/Strudel data | Clean (classical math) | High |
| 6 | **Pc-set classification**: normal/prime form, interval vector (F6) | Medium | Medium — analysis/naming, not generation | Medium — canonical names aid verification | µs-scale ≤12 pcs | Forte/Rahn standard names | Clean | High |
| 7 | **Exact voice-leading assignment** ≤6 voices (F7) | Medium | Medium — optimisation + geometry | High — deterministic optimum, fuel-chargeable | 0.4ms worst (6v) | — | Clean | Medium (replaceable by O(v³)) |
| 8 | **Music/graphics affine duality** (F9) | High | Medium — shared transform concept | Medium | O(n) | Turtle/W1 already in kernel | Clean | Medium (needs graphics lane) |

## Recommended minimal Simon music surface (for Round 2 prototyping in-language)

Keeping W2's proven shape (`list<NoteIn>` + `map_ctx` + `music.note` actions):

1. **Pitch**: integer step `num` (must be integral; checker/host validates).
   Steps-per-octave is a *context* value (like W2's `Transform`), not a type.
2. **Time**: integer **ticks per cycle** in-language (exact, bounded, AI-friendly);
   rational-pair `{n, d}` records only if polymeter-in-source is required.
   **[H]** Ticks first; rationals at host query boundary if needed.
3. **Verbs** (pure named functions over note lists): `transpose(k)`,
   `invert(axis)`, `retrograde`, `canon(k, delayTicks)`, `euclid(k, n, pitch)`,
   `stack`, `cat` — exactly the operations exercised in `prototypes/`.
4. **Analysis helpers** (host/library, not core): prime form / interval vector
   naming; voice-leading distance with fuel charged per permutation.
5. **Rendering (host-owned)**: temperament tables (12-EDO, just ratios, 19/31-EDO)
   map steps → cents/frequency; synthesis stays behind `music.*` actions (F8).

## Explicitly not recommended

Float musical time · MIDI numbers as core pitch type · copying any
TidalCycles (GPL-3.0) or Strudel (AGPL-3.0) code · unbounded lazy pattern
streams in core · PLR presented as temperament-general (it is Z12 triadic) ·
synthesis in the language kernel.

## Questions for Lucy / other disciplines

1. Ticks-per-cycle vs rational pairs as Simon's in-language time (core lane)?
2. Shared affine-transform kernel with graphics (F9)?
3. Temperament data ownership and microtonal playback at the host (rendering)?
4. Voice-leading fuel charging + max exact voices before greedy fallback (F7)?
5. Fretpress: inspect in a later round, or is it out of scope for Simon core?

## Bottom line

**[X]** A mathematically coherent, expressive, computationally economical musical
foundation for Simon is: **integer steps + exact time + transformational verbs +
Euclidean rhythm generation**, with temperaments, synthesis, and set-class
analysis at the edges. Every component was prototyped, property-tested (13/13),
demonstrated on real musical examples, and measured in microseconds at musical
sizes — with licence-clean, original implementations throughout.
