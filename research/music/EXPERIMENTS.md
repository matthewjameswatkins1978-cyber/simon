# EXPERIMENTS — SIMON-MUSIC-001

All experiments are in `prototypes/` (zero dependencies; Node ≥18 for `node:test`).
Observed environment: Node v24.19.0, Windows, this checkout at `b394868` + lane files.

## How to reproduce

```powershell
node --test research/music/prototypes/music.test.mjs   # 13 property tests
node research/music/prototypes/example.mjs             # musical demonstrations
node research/music/prototypes/bench.mjs               # cost measurements
```

## Test evidence [X]

13/13 tests pass (final run, after fixes logged in JOURNAL.md):

| Test | Property asserted |
|---|---|
| rational exactness | 1/3+1/3+1/3 = 1 exactly; reduction; float contrast |
| 3:4 polyrhythm | both voices onset at 0; exact boundary coincidence |
| polymeter | 3/4-cycle queried to t=3; boundaries hit integers only at 0 (next at 3) |
| TnI group laws | inversion involution; `I5∘T2 = I3` for all 12 pcs |
| pc-set theory | normal form, prime form (0,3,7), interval vector ⟨0,0,1,1,1,0⟩, orbit sizes 24 vs 4 |
| PLR | 2 common tones + 1 semitone move for all ops/modes; textbook C→Em (L), C→Am (R) |
| PLR hexatonic | R,P,L,P walk stays in {0,1,4,5,8,9} |
| Euclidean | maximally-even gaps for 6 (k,n); E(3,8) canonical form |
| voice leading | exact minima incl. a crossed-voices case greedy pairing gets wrong |
| pattern algebra | cat/retrograde/invert/transpose deterministic outputs |
| canon | 6 events; transposed voice onsets exactly 1/2, 3/4, 1 |
| temperaments | 12-EDO fifth −1.955¢; 19-EDO 694.74¢; 31-EDO 696.77¢; just octave exact |
| duality | pitch-circle reflection = turtle-walk reflection (numeric) |

## Musical examples [X] (from `example.mjs` output)

- Subject `C4 E4 G4 E4 D4` (exact 1/8 grid) → retrograde, inversion about C4,
  retrograde-inversion, and canon at the fifth delayed 1/2 cycle — all printed
  with exact rational onsets.
- PLR hexatonic cycle: Am →(P) A+ →(L) C#m →(P) D♭+ →(L) Fm →(P) F+ →(L) Am;
  pitch classes touched exactly {0,1,4,5,8,9}.
- Euclidean: tresillo `10010010`, bossa clave `1001001000100100`, E(5,8),
  E(7,16), E(4,7) grids.
- 3:4 stack and 3/4-polymeter query windows printed with exact onsets.
- Voice-leading neighbours of C major: Em(1) < G(3) < Dm(7) < F=A(9) < Am(10).
- Temperament table (fifth/third cents errors for 12/19/31-EDO and just-12).
- Pitch-circle vs turtle inversion: mirrored coordinates, y-negated.

## Cost measurements [X]

Method: median of 7 batches × N reps via `performance.now()`, warmed up;
machine-local evidence (absolute numbers will vary; orders of magnitude and
scaling are the findings).

| Operation | Median | Scaling |
|---|---|---|
| float add (contrast) | 0.025 µs | O(1) |
| rational add (1/3+1/7) | 0.189 µs | O(1), gcd on small ints |
| `centsOf` (just-12) | 0.079 µs | O(1) |
| euclidean E(5,16) / E(12,64) | 1.51 / 4.62 µs | O(n) |
| normalForm (4 pcs) | 2.42 µs | O(m²) rotations |
| primeForm (5 pcs) | 7.04 µs | O(m²) ×2 |
| TnI orbit (4 pcs) | 20.7 µs | O(24·m log m) |
| voiceLead 2v / 3v / 4v / 5v / 6v | 1.2 / 2.4 / 11.1 / 61.5 / 395 µs | O(v!·v) exact |
| pattern query (8 cycles, 56 hits) | 5.55 µs | O(cycles × events) |

Interpretation: every mechanism except exact voice leading is linear-or-better
in musical input sizes and microseconds-cheap; voice leading is factorial but
bounded (≤6 voices ≈0.4ms worst observed). All sit far inside Simon-scale fuel
budgets (50,000 default) if charged per operation/permutation. **[H]**

## Negative results (kept, per evidence discipline)

- First Björklund implementation: wrong (gaps 2,2,4; crash at E(5,8)) — replaced
  by floor form; see JOURNAL.
- First PLR example walk (R,P,L,P,R,P from C) exits its hexatonic collection at
  step 5 — the true 6-cycle is alternating P,L from Am (FINDINGS F4).
- 31-EDO does **not** approximate the just fifth within a cent (5.18¢ narrow);
  its strength is thirds (0.78¢) in these measurements.
- Rational arithmetic is ~8× float cost — irrelevant at musical scales, but
  recorded rather than rounded away.
