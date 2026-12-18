# JOURNAL — SIMON-MUSIC-001 (Round 1)

Evidence labels: **[E]** established result · **[X]** experimental evidence (this lane) ·
**[H]** hypothesis · **[S]** speculation. Only [X] items were executed here.

## 2026-12-17 — Lane established

- Branch `research/music` at `b394868` ("Initialize music research lane"); owned
  directory `research/music/` only. No core files touched. Baseline Simon kernel:
  zero runtime dependencies, pure `plan()` / host-validated `run()`, bounded fuel
  (50,000 default), no closures/recursion, single `num` (IEEE-754 double) type.
- Existing workload W2 (`examples/w2_music_pattern.simon`) already demonstrates the
  target shape: a list of note records transformed by inversion
  `2*axis - pitch`, transposition, and clamping via `map_ctx`, emitting
  `music.note(...)` actions. Round 1 asks how much *musical structure* that shape
  can carry exactly, cheaply, and without assuming 12-EDO. **[X]**

## 2026-12-17 — Licence check changed the reuse plan

Fetched upstream `LICENSE` files directly:

- TidalCycles: **GPL-3.0** → mechanisms may be studied and reimplemented; code may
  not be copied into an MIT-bound, zero-dependency kernel.
- Strudel: **AGPL-3.0** → same conclusion, stronger.

Decision: reimplement the *pattern-query mechanism* from first principles in the
prototype; cite papers/software as sources, copy no code. **[E]** (licence texts observed)

## 2026-12-17 — Prototype built; tests found real bugs

Built `prototypes/music.mjs` (~180 lines, zero imports): rational time, integer
pitch steps + temperaments, Z_n pitch-class sets (normal/prime form, interval
vector, TnI orbit), neo-Riemannian PLR, Euclidean rhythms, exact voice-leading
search, pattern algebra with rational-window query, canon, pitch-circle/turtle
duality. 13 property tests in `music.test.mjs`.

Failures found by the tests and fixed (evidence the tests have teeth):

1. `rotations()` sliced the wrong half when building pc-set rotations →
   normal form returned garbage `[0,12]`. One-token fix.
2. Hand-written Björklund loop was wrong (E(3,8) gaps 2,2,4; E(5,8) crashed).
   Replaced with the floor/Bresenham form, which is provably maximally even and
   in Björklund's rotation class; tests assert the maximally-even property.
3. Two of *my own test expectations* were wrong and were corrected to observed
   truth: voice-leading cost 10 not 9; 31-EDO's fifth is 696.77¢ (5.18¢ narrow),
   not "within a cent". 19-EDO fifth: 694.74¢ (7.22¢ narrow).
4. A TnI group-law identity in my test was misstated; corrected to
   `I5 ∘ T2 = I3` (inversion composed with transposition shifts the axis).

Final state: **13/13 tests pass**; `example.mjs` and `bench.mjs` run clean
(full transcripts summarised in EXPERIMENTS.md). **[X]**

## 2026-12-17 — Headline findings (detail in FINDINGS.md)

- Exact rational time and integer pitch steps cost ~0.2µs and ~0.03µs-class
  operations locally; every musical mechanism tested sits orders of magnitude
  inside Simon-scale budgets at musical sizes. The only superlinear cost is
  exact voice-leading search (factorial in voices; 0.40ms at 6 voices) — bounded
  and replaceable by an O(v³) assignment algorithm if larger forces appear. **[X]**
- PLR alternating P,L from A minor cycles through exactly six triads in one
  hexatonic collection {0,1,4,5,8,9} and returns to Am — observed, not assumed. **[X]**
- One affine map (inversion about C) simultaneously mirrors the pitch circle and
  negates a turtle walk's turning angles — the music/graphics duality is the
  *same* group action, not an analogy. **[X]**

## Open questions carried to Round 2 / Lucy

- Simon core has only float `num`: exact time inside `.simon` source needs either
  integer tick grids per cycle or `{num, den}` pair records (recommendation in
  RECOMMENDATIONS.md). A core rational type is out of this lane's authority.
- Fretpress was not inspected and no dependency was introduced; flagged as a
  question for the director rather than silently skipped.
- Species-counterpoint constraint rules, tuning *search* (which temperament fits
  a passage), and synthesis/rendering are deferred; see RECOMMENDATIONS.md.

## 2026-12-18 — Research reactivation check-in

- Lane: `research/music` in `F:\Projects\simon-research-music`; agent model
  `opencode-go/deepseek-v4.1-flash` (DeepSeek V4.1 Flash 1214).
- Branch/HEAD at check-in: `research/music` @
  `a6d7bbe6e0ae9a06fbf86252d8a92b8a74b7f65c`, clean, matching
  `origin/research/music` (remote SHA verified).
- Last completed work: SIMON-MUSIC-005 (Round 5) — native creative
  vocabulary, independent oracle, three 12-EDO/19-EDO dogfood pieces, 10/10
  tests on a clean `641045c` production snapshot, committed under
  `research/music/round5/` (tested code `e308ad7b…`, receipt `a6d7bbe`).
- Readiness: ready for a new commission; prior Rounds 1–5 preserved; no
  production edits, merges, paid calls or other-worktree writes made during
  reactivation. Awaiting Lucy's specific commission.
