# FINDINGS — SIMON-MUSIC-001

Labels: **[E]** established · **[X]** experimental (executed in this lane) ·
**[H]** hypothesis · **[S]** speculation. Costs are local medians from
`prototypes/bench.mjs` (see EXPERIMENTS.md for method and caveats).

## F1. Pitch = integer step; temperament is a rendering codec — ranked #1

**[E]** context: MIDI numbers silently fuse pitch with 12-EDO tuning.
**[X]** Representing pitch as an integer *step* from a tonic, with steps-per-octave
`S` as context, costs nothing (integer add/subtract) and makes 12-EDO (MIDI),
19-EDO, 31-EDO, and just ratios all instances of one codec at the rendering
boundary: `[X]` 12-EDO fifth error −1.96¢, 19-EDO −7.22¢, 31-EDO −5.18¢,
just-12 exact by construction; `centsOf` ≈ 0.08µs/op.
Musical structure (intervals, sets, voice leading) is then *tuning-independent*,
and microtonality is free rather than bolted on. This is the single highest-value
representation decision. **[H]** Simon integration: step as integer-valued `num`
fits W2's existing shape unchanged.

## F2. Exact rational time; patterns queried over windows — ranked #2

**[E]** TidalCycles' core mechanism (S10): a pattern is a function of a time
window, queryable over any interval, with cycle length possibly ≠ 1 (polymeter).
**[X]** Reimplemented with reduced-integer rationals: `1/3+1/3+1/3 = 1` exactly
(floats cannot promise this), 3:4 polyrhythm coincides exactly at the boundary,
and a 3/4-cycle pattern realigns with the bar only at t=3 (lcm(3/4,1)) — all
asserted by tests. Cost: rational add ≈0.19µs (≈8× float add, still negligible);
query of 56 hits ≈5.5µs. **[E]** Float time would make coincide/alignment checks
probabilistic; exact rationals make them decidable — decisive for an AI-first
language whose outputs must be *checkable*. **[H]** In-language encoding via
integer ticks-per-cycle is the cheapest Simon-native form (see RECOMMENDATIONS).

## F3. Transformations as composable values (Lewin) — ranked #3

**[E]** Lewin's transformational theory (S1): musical objects + group of
transformations; analysis = finding which transformations a piece uses.
**[X]** Affine maps `x → ax+b` on steps/pitch-classes (transpose, invert, TnI)
compose, invert, and satisfy group laws (`I5∘T2 = I3`); retrograde and
inversion act on whole patterns; canon = pattern + delayed transposed copy
(exact rational delay, asserted in tests). Cost: O(events) per map. This gives
Simon *musical verbs* (transpose, invert, retrograde, canon) instead of raw
note lists — the difference between generating MIDI events and understanding
relationships, which is the packet's core demand.

## F4. Neo-Riemannian PLR on triads — ranked #4 (specialised form of F3)

**[E]** P/L/R (S4): each preserves two common tones, moves one voice by semitone.
**[X]** Verified for all 6 mode/op combinations from C; alternating P,L from
A minor cycles Am→A+→C#m→D♭+→Fm→F+→Am through exactly the hexatonic collection
{0,1,4,5,8,9}. Cheap (set ops on ≤3 pcs) and expressively large: whole harmonic
journeys in 4 primitive ops. Caveat: prototype is Z12-specific (triad quality
is a 12-EDO concept); in other temperaments the *common-tone* idea generalises
(S3) but P/L/R names do not. **[H]** Recommend PLR as a named library surface
over steps, not core semantics.

## F5. Euclidean rhythms — ranked #5

**[E]** (S6–S9): E(k,n) maximally-even distributions underlie tresillo, clave,
bossa families. **[X]** Floor-form generator is O(n) (E(12,64) ≈4.6µs);
maximally-even property (gaps differ ≤1) property-tested for six (k,n) pairs;
rotation to conventional tresillo (`10010010`) and bossa-clave
(`1001001000100100`) phases demonstrated. One function replaces tables of
hand-entered rhythms and *explains* them. Interop: identical strings are the
 lingua franca of drum machines/Strudel `euclid()` — data compatible even
though code is not reusable (AGPL).

## F6. Pitch-class set classification (normal/prime form, interval vector) — #6

**[E]** (S5). **[X]** Reproduces textbook results: major/minor triads share prime
form (0,3,7) (set class 3-11), interval vector ⟨001110⟩ (ic3,4,5), TnI orbit
sizes 24 (triad) vs 4 (augmented triad — symmetry made visible). Costs:
normal form ≈2.4µs (4 pcs), prime form ≈7µs, full TnI orbit ≈21µs.
Value is *analysis and naming* (AI can classify/verify chords it generates);
it should not be the generation core. Bound: fine for ≤12 pcs.

## F7. Voice-leading geometry = min-movement assignment — ranked #7 (derived)

**[E]** Tymoczko (S2/S3): chord spaces where distance = how little voices move;
consonant/symmetric chords have many short connections.
**[X]** Exact minimum-cost assignment by bounded permutation search: from
C4-E4-G4, nearest neighbours are Em (cost 1), G (3), Dm (7), F/A (9), Am (10) —
a musically meaningful geometry falling out of one algorithm. Cost is the
lane's only superlinear item: 2 voices 1.2µs → 6 voices ≈0.40ms (v!·v).
**[H]** For Simon: exact search ≤6 voices is acceptable inside fuel budgets;
beyond that, keep-order greedy or an O(v³) Hungarian assignment. **[S]** A
future "geometry" surface — nearest-neighbour chord suggestions, PLR path
finding — is then a thin layer over F7+F4, no new mathematics needed.

## F8. Structure ≠ performance ≠ rendering (architectural finding)

**[X]** The prototype's three-layer split held cleanly: steps/rationals/sets
(structure) → pattern query/transforms (performance instructions) → temperaments
and cents (rendering; floats appear *only* here). Sound synthesis belongs to
the host renderer behind `music.note`-style actions (as W2 already assumes);
nothing musical requires floats in the core. **[H]** This split is what lets
one Simon program be rendered as 12-EDO MIDI, just-intonation synth, or
31-EDO microtonal playback without change.

## F9. Music/graphics duality is one group action — ranked #8

**[X]** Inversion about C (`step → 2·60 − step`) reflects the pitch circle
(y → −y, asserted numerically) and simultaneously negates every turtle turning
angle, mirroring the drawn walk. **[E]** context: both are the dihedral action
on a cyclic group. Practical consequence: a single "affine transform" concept
serves Simon's two founding disciplines (graphics + music); transforms learned
in one domain transfer verbatim to the other. **[S]** A shared geometry kernel
(pitch circle = hue/heading circle) is plausible but needs the graphics lane.

## Rejected / deferred alternatives

| Alternative | Verdict | Reason |
|---|---|---|
| Float onset times | **Reject** | Alignment/coincidence becomes approximate; uncheckable by AI. [X] |
| MIDI-number pitch as the core type | **Reject** | Bakes in 12-EDO; microtonality becomes an afterthought. [E][X] |
| Copying TidalCycles/Strudel code | **Reject** | GPL-3.0 / AGPL-3.0 vs MIT-bound zero-dependency kernel. [E] (licences fetched) |
| Unbounded pattern streams (lazy infinite) | **Defer** | Conflicts with Simon boundedness; windowed query over finite patterns gives the same musical results. [H] |
| Hungarian assignment now | **Defer** | Exact ≤6-voice search is 0.4ms worst case; complexity not yet justified. [X] |
| Synthesis/DSP in the musical core | **Reject (this lane)** | Rendering-layer concern (F8); keeps core tiny and host-owned. [H] |
| Species-counterpoint rule engine | **Defer** | Plausible as constraint checks over steps+rationals, but untested here. [H] |
| Fretpress integration | **Defer** | Not inspected this round; no dependency introduced (per packet). Open question for director. |

## Questions for the other disciplines

1. **Core/language**: rationals inside `.simon` — tick grids per cycle, or
   `{num, den}` pair records with library helpers? (Ticks recommended; F2.)
2. **Graphics**: is a shared affine/dihedral transform kernel wanted (F9)?
3. **Host**: temperament data + synth rendering behind `music.*` actions —
   who owns tuning tables, and is 31-EDO/just playback a host feature?
4. **Fuel accounting**: should exact voice-leading search (F7) charge fuel
   per permutation, and at what voice count does the host require greedy?
