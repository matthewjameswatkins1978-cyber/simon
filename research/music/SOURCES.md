# SOURCES — SIMON-MUSIC-001

Licence discipline: papers describe mechanisms (not copyable code); software below
was checked at its upstream `LICENSE` on 2026-12-17. This lane copies no code from
any external project. "Verified" = title/authors/publisher confirmed by web search
or direct fetch during this round.

| # | Source | Mechanism taken | Verified | Licence / reuse note |
|---|---|---|---|---|
| S1 | Lewin, *Generalized Musical Intervals and Transformations* (Yale UP 1987; Oxford UP 2007) | Transformational theory: intervals as group elements acting on musical objects; transformation graphs/networks. Basis for treating Tn/TnI and PLR as first-class composable *values*. | Yes — Oxford Academic listing | Book (© publisher). Ideas reimplemented; no text/code copied. |
| S2 | Tymoczko, "The Geometry of Musical Chords", *Science* 313 (2006), DOI 10.1126/science.1126287 | Chords as points in orbifold voice-leading spaces; line segments = voice leadings; consonance/symmetry correlations. | Yes — science.org + Princeton PDF | Paper. Mechanism reimplemented as min-movement assignment. |
| S3 | Callender, Quinn & Tymoczko, "Generalized Voice-Leading Spaces", *Science* 320 (2008) | Generalisation of S2 to arbitrary pitch systems (not just 12-EDO). Supports steps-per-octave generality. | Yes — cited on author's publication list | Paper. |
| S4 | Cohn, neo-Riemannian theory (e.g. "Neo-Riemannian operations, hexatonic collections, and the theory of transformation", *Music Theory Spectrum* 20, 1998) | P/L/R operations on triads; hexatonic cycles. | Standard reference; definitions cross-checked by property tests (2 common tones, 1 semitone move) | Paper. Operations reimplemented from definitions. |
| S5 | Forte, *The Structure of Atonal Music* (1973); Rahn, *Basic Atonal Theory* (1980) | Pitch-class set theory: normal form, prime form, Tn/TnI set classes, interval vector. | Standard; prime form of major triad = (0,3,7), set class 3-11, reproduced by prototype | Books. Algorithms are classical; implemented from definitions. |
| S6 | Toussaint, "The Euclidean Algorithm Generates Traditional Musical Rhythms" (BRIDGES 2005; extended Banff PDF) | Euclidean rhythms E(k,n) generate traditional rhythms (tresillo, clave families). | Yes — McGill PDF | Paper; algorithm now public-domain mathematics. |
| S7 | Gómez, Taslakian & Toussaint, "Structural properties of Euclidean rhythms", *J. Mathematics and Music* 3 (2009), DOI 10.1080/17459730902819566 | Recursive structure of Euclidean rhythms; maximally-even characterisation. | Yes — DOI lookup | Paper. |
| S8 | Bjorklund (1997), Bell Labs memorandum (as transmitted by S6) | Original Euclidean-rhythm generation algorithm. Prototype uses the equivalent floor/Bresenham form instead (see EXPERIMENTS.md for why). | Via S6/S7 | Algorithmic idea; classical. |
| S9 | Bresenham, "Algorithm for computer control of a digital plotter", *IBM Systems Journal* (1965) | Floor-form maximally-even distribution (line-drawing). Same mathematics as S8. | Standard | Paper; algorithm classical. |
| S10 | McLean et al., TidalCycles (Haskell live-coding) | Pattern as a *queryable function of time*: patterns are queried over windows, support polymeter (patterns with non-unit cycle lengths), cat/stack/transform algebra. | Yes — pattern semantics described from documentation knowledge; mechanism reimplemented and tested independently | **GPL-3.0 (LICENSE fetched 2026-12-17). Code must NOT be copied into Simon.** Mechanisms only. |
| S11 | Strudel (JS port of TidalCycles ideas) | Same pattern-query mechanism in a JS/browser idiom; relevant interop target. | Yes — LICENSE fetched | **AGPL-3.0 (fetched 2026-12-17). Code must NOT be copied.** Interop = data/format compatibility only, if pursued. |
| S12 | Just intonation / temperament theory (Helmholtz; Partch; standard EDO approximation theory) | Exact ratio temperaments vs equal divisions; cents as rendering measure; 12/19/31-EDO fifth/third errors. | Standard; all numbers in this lane computed by the prototype, not quoted | Classical mathematics. |
| S13 | Simon kernel baseline (this repo: `docs/FOUNDING_DESIGN.md`, `docs/SEMANTICS.md`, `examples/w2_music_pattern.simon`) | Host-owned actions, bounded pure planning, W2 note-list shape. The integration target. | Yes — read at b394868 | MIT-bound project code. |

Not consulted: Fretpress (no dependency introduced; see JOURNAL open questions);
any audio/synthesis library (rendering is a host concern — see FINDINGS F8).
