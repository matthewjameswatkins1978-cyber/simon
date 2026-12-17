# EXPERIMENTS — SIMON-MATH-002

Environment: Node v24.19.0, Windows, zero dependencies.
Reproduce:
```
node --test research/mathematics/round2/compare.test.mjs
node research/mathematics/round2/bench.mjs
```

## Tests — 6/6 pass (~140 ms)
| Test | Evidence |
|---|---|
| Oracle musical-time fixtures | ⅓+⅓+⅓=1 exact; align(3,4)=12; align(¾,1)=3; pickup onsets [−⅓,0,⅓,⅔] |
| Windows/durations/ticks | [lo,hi) lo-inclusive/hi-exclusive; zero & negative durations rejected; toTicks(⅓,960)=320 exact; toTicks(1/7,960) rejected, never rounded |
| Seeded oracle comparison | seed 20261217, 4,000 pairs (~35% near MAX_SAFE_INTEGER, prime denominators): **agree=7,836, conservative-rejections=5,552, wrong=0** |
| Cross-cancellation | (MAX−2)/(MAX−3)·(MAX−3)/(MAX−2)=1 accepted exactly; MAX+MAX addition rejected `RAT_OVERFLOW`, not rounded; 1.5 rejected `RAT_NON_SAFE_INTEGER`; sign normalisation 2/−4 → −1/2 |
| Representation minimality | LCM{3,5,7,11}=1155 tick-grid growth demonstrated |
| F03 narrow fixes | matRotate(1e308) → `ANGLE_OUT_OF_DOMAIN`, NaN → `NON_FINITE_INPUT`; randInt unsafe range rejected; seeded randInt deterministic; unsafe seed rejected |

Classification honesty: every safelib non-agreement in the seeded run is a *conservative rejection* (oracle has an exact answer, safelib refuses) — counted separately from wrong answers, of which there were none. The rejection rate is inflated by design: over a third of generated cases sit near the safe-integer boundary, far beyond musical-time magnitudes (denominators ≤ a few hundred, numerators ≤ pattern lengths), where rejection was not observed in the small-value stratum (agree-only).

## Benchmarks (single run, indicative)
| Op | Time / 100k ops | ≈ ops/s |
|---|---|---|
| BigInt oracle add | 60.5 ms | 1.7M |
| Safe-int add | 16.5 ms | 6.1M |
| Safe-int mul (cross-cancelled) | 9.1 ms | 11M |
| Oracle onsets ×12 thirds (per 10k patterns) | 39.6 ms | 250k patterns/s |
| Seeded randInt (per 20k) | 2.7 ms | — |

## Files
`oracle.mjs` 42 lines · `safelib.mjs` 60 lines · `compare.test.mjs` 76 lines · `bench.mjs` 10 lines. Round 1 files untouched.
