# EXPERIMENTS — research/graphics/round7 (SIMON-GRAPHICS-007)

Node v24.19.0, Windows 11. Local evidence only; nothing outside
`research/graphics/round7/`; no paid calls or downloads. All randomness is
seeded mulberry32 (seeds recorded in artifacts) — fully reproducible.

## E1 — Mechanism tests (primary evidence)

```
node --test "research/graphics/round7/prototypes/lib/*.test.js"
```

**Observed: 14 tests, 14 pass, 0 fail, ~686 ms.**

| File | Tests pin down |
|---|---|
| `flatten.test.js` (8) | **tolerance honored (oracle-measured, 100 seeded curves)**; strict hull-bound property (25 curves); determinism + exact endpoints; degenerate cases (collinear = 1 segment, cusp within tolerance, point curve); fail-closed validation + budgets; **FD recurrence correctness vs direct evaluation (25 curves × 17 points, < 1e-6)**; **deterministic naive line-test MISS vs hull-bound hit (negative result)**; uniform at matched budget misses where adaptive hits (30 curves) |
| `sdf.test.js` (6) | **exact agreement with brute-force oracle on 50 seeded random grids (cell-by-cell)**; hand-derived cases (single seed 5×3 map, filled, diagonal — incl. one corrected hand oracle); exact squared integers at distance 63√2; fail-closed validation (shape/dims/seed fn/non-bool/empty/too large); determinism; measured scaling vs brute force with exactness spot-checks |

## E2 — Full-lane regression (rounds 3–7)

```
node --test "research/graphics/round3/prototypes/lib/*.test.js" "research/graphics/round4/prototypes/lib/*.test.js" "research/graphics/round5/prototypes/lib/*.test.js" "research/graphics/round6/prototypes/lib/*.test.js" "research/graphics/round7/prototypes/lib/*.test.js"
```

**Observed: 156 tests, 156 pass, 0 fail** (72+27+28+15+14). Rounds 3–6
unmodified.

## E3 — Measurements (bench: quality, speed, memory, code cost)

```
node research/graphics/round7/prototypes/bench/bench.mjs
```

`evidence/flatten-quality.json` (seeds 20261218 / 987654321):

| Scene × tol | Adaptive segs / deviation / misses | Naive misses | Uniform(matched) misses |
|---|---|---|---|
| sprites × 0.1 | 1030 / 0.074 / **0** | 1 | 12 |
| sprites × 0.5 | 476 / 0.372 / **0** | 2 | 14 |
| sprites × 2 | 255 / 1.395 / **0** | 4 | 1 |
| complex × 0.1 | 1623 / 0.075 / **0** | 0 | 9 |
| complex × 0.5 | 746 / 0.366 / **0** | 0 | 6 |
| complex × 2 | 381 / 1.478 / **0** | 0 | 3 |

Build time ≤ 1.6 ms per 64-curve scene; output memory = 2×16 B/segment
(reported per row).

`evidence/sdf-scaling.json`:

| Grid | Exact EDT | Brute force | Speedup | Diffs vs oracle | Memory |
|---|---|---|---|---|---|
| 32² | 1.0 ms | 9.4 ms | 9.3× | 0 | 8 KiB |
| 64² | 1.1 ms | 33.3 ms | 29.5× | 0 | 32 KiB |
| 128² | 1.5 ms | 556.9 ms | 366× | 0 | 128 KiB |
| 192² | 2.5 ms | — (quadratic) | — | — | 288 KiB |
| 256² | 4.6 ms | — | — | spot-check exact | 512 KiB |

`evidence/code-cost.json`: `flatten.js` 6,292 B (~1.6k approx tokens),
`sdf.js` 3,376 B (~0.8k) — tokens are chars/4 approximations, labelled.

## E4 — Negative results (recorded, not hidden)

- **3/4 flatness shortcut unsound** (FINDINGS F1.1): first full run failed on
  curve 0 (measured 0.5145 > tol 0.5). Deterministic counter-example now a
  test.
- **INF=1e18 sentinel breaks parabola arithmetic** (F1.2): hand-derived
  5×3 case returned 5 vs expected… the oracle itself was wrong there (expected
  9 but nearest seed is at distance 5) — corrected the hand oracle AND the
  sentinel after the envelope errors reproduced on random grids.
- **First oracle measured the wrong direction** (vertices vs finite samples =
  sampling gap mislabeled as error); reworked to exact point-to-segment in the
  guarantee direction with the sampled direction reported separately.
- **Forward-difference draft had basis-mixing errors** caught before testing by
  review; recurrence now proven against direct evaluation.

## E5 — Method discipline

All file mutations via Threadmoth (JSON request route for multiline/marked
text); seeded reproducibility throughout; production snapshot `f8140ae` and
roadmap `6990a09` read-only; rounds 3–6 untouched.
