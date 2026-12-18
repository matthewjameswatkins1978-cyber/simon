# research/graphics/round7 — frontier & forgotten graphics algorithms (SIMON-GRAPHICS-007)

Exceptional mechanisms for Simon graphics: modern research (2023–2026) read
against overlooked historical technique (1960s–2000s), novelty never treated
as evidence. Two bounded original prototypes with independent oracles and
measured quality/speed/memory/code cost; eight-candidate shortlist with
verdicts; negative results recorded.

## Map

| Path | What |
|---|---|
| `CANDIDATES.md` | 8 mechanisms: domain, failure modes, licensing, integration contract, RECOMMEND/DEFER/REJECT + measured summary |
| `FINDINGS.md` | F1–F5 incl. two negative results (unsound flatness shortcut; sentinel arithmetic trap) |
| `EXPERIMENTS.md` | Commands + observed results (14/14, 156/156 regression, bench tables) |
| `RECOMMENDATIONS.md` | Two shippable builtins (`gfx.bezier_path`, `gfx.sd_mask/sd_sample`), adopt-by-policy items, design lessons |
| `RECEIPT.md` | Compact SHA-bound receipt |
| `prototypes/lib/flatten.js` | **Prototype 1**: adaptive tolerance-bounded cubic flattening (strict convex-hull bound) + uniform/FD/naive baselines |
| `prototypes/lib/sdf.js` | **Prototype 2**: exact squared Euclidean DT (lower envelope of parabolas: Danielsson→Meijster→Felzenszwalb-Huttenlocher) |
| `prototypes/lib/*.test.js` | 14 tests incl. seeded oracle comparisons and deterministic counter-examples |
| `prototypes/testing/` | Independent oracles: brute-force Hausdorff-ish curve distance; brute-force grid EDT |
| `prototypes/bench/bench.mjs` | Seeded quality/speed/memory/code-cost harness |
| `evidence/` | `flatten-quality.json`, `sdf-scaling.json`, `code-cost.json` |

## Run

```
node --test "research/graphics/round7/prototypes/lib/*.test.js"                  # 14 tests
node research/graphics/round7/prototypes/bench/bench.mjs                         # measurements
node --test "research/graphics/round{3,4,5,6,7}/prototypes/lib/*.test.js"        # 156 regression (see EXPERIMENTS E2)
```

## Sources (studied; code is clean-room original)

Vello ARCHITECTURE.md (Sparse Strips coarse/fine; linebender, 2023–2026);
Kurbo flatten docs + constants (tolerance = Hausdorff; TO_QUAD_TOL 0.1);
Levien & Uguray, "GPU-friendly Stroke Expansion", PACM CGIT 2024
(arXiv:2405.00127); Felzenszwalb & Huttenlocher, "Distance Transforms of
Sampled Functions", Theory of Computing 8(19), 2012; Meijster/Roerdink/
Hesselink 2000; Danielsson, "Euclidean distance mapping", CGIP 14, 1980;
Carpenter, "The A-buffer", SIGGRAPH 1984; Sederberg & Nishita fat-line
clipping (+ 2022 hybrid-clipping refinement); Shewchuk adaptive predicates
1997. Production snapshot `f8140ae` and `design/simon-0.1-roadmap@6990a09`
read read-only.
