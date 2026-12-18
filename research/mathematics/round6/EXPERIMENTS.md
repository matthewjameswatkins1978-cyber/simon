# EXPERIMENTS — SIMON-MATH-006

Environment: Node v24.19.0, Windows, this machine. Zero dependencies beyond this repo.
Reproduce:
```
node --test research/mathematics/round6/contract.test.mjs
node research/mathematics/round6/bench.mjs
node --test research/mathematics/round5/round5.test.mjs research/mathematics/round4/spikes.test.mjs research/mathematics/round3/field.test.mjs  # regression: 34/34
```

## Tests — 7/7 pass (~150 ms)
| Test | Evidence |
|---|---|
| Conformance fixtures (8) | every expected status/rms ceiling/tolerance class/condition floor reproduced; measured work ≤ static bound on all |
| Analytic oracles | ellipse & composite residuals at fitted params recomputed from direct formulas agree (1e-13 class) |
| Kasa oracle | independent algebraic circle fit agrees with contract fit <1e-6 (θ flagged unidentifiable at a=b — genuine degeneracy, handled) |
| Jacobian cross-check | dual vs central-FD max diff 2.5e-10 |
| Reproducibility | canonical results byte-identical across runs; distinct fixtures distinct |
| Bounds | fitted params inside declared bounds; out-of-bounds init → INVALID |
| Cost bound | composite actual 2016 dual passes vs static upper 13440 (6.7× headroom), bound is an envelope not a guess |

## Measured fixture table (bench.mjs)
ellipse-full CONVERGED rms 5.19e-14 (15 ms) · composite CONVERGED 1.55e-13 (16 ms) ·
warped-circle CONVERGED 7.85e-17, 5 iters (3 ms) · arc-degenerate MAX_ITER rms 1.28e-4
cond 1.19e7, bound exactly consumed (42 ms) · noisy CONVERGED rms 6.54e-3 ·
budget fixture BUDGET_EXCEEDED with 0 dual passes spent · both INVALID fixtures
return in 0 ms with codes. Fixtures fingerprint: `4257e788`.
