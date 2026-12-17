# EXPERIMENTS — SIMON-MATH-001

Environment: Node v24.19.0, Windows, this machine. Zero dependencies (Node built-ins only).
Reproduce: `node --test research/mathematics/prototypes/prototypes.test.mjs` and `node research/mathematics/prototypes/bench.mjs`.
Note: repo-wide `npm test` could not run in this checkout (`tsc` not installed; devDependencies absent) — pre-existing, untouched by this lane. Prototypes are deliberately standalone so evidence does not depend on it.

## Tests — 5/5 pass (129 ms)
| Prototype | LOC (impl) | Assertion highlights |
|---|---|---|
| `dual.mjs` | 14 | d/dx [x·sin x] at 1.3 = analytic value to 1e-12; d/dx x² at 3 = 6 |
| `rotor.mjs` | 20 | R(π/2)·(1,0) = (0,1); rotor composition adds angles; reflection across x-axis flips y |
| `rational.mjs` | 22 | ⅓+⅓+⅓ = 1 exactly (BigInt); ⅔·¾ = ½; interval product contains true value |
| `integrators.mjs` | 21 | explicit Euler explodes; symplectic/Verlet bounded over 100k steps |
| `patterns.mjs` | 27 | Euclidean(3,8) has 3 onsets maximally spread; SDF sign convention; splitmix32 same-seed = same stream |

## Benchmarks (200k ops unless stated; single run, indicative not lab-grade)
| Operation | ops/sec | vs baseline |
|---|---|---|
| dual mul+sin derivative eval | 3.1 M | — (derivative included; a plain float eval would be ~10–50× faster but carries no derivative) |
| rotor rotate (2 geometric products, allocating) | 1.2 M | naive float matrix expression measured 73 M — see caveat |
| rational add (BigInt, normalising) | 2.1 M | float add 148 M (~70× faster) |
| velocity Verlet step | 40 M | RK4 step 7.4 M (Verlet ~5.5× cheaper per step) |
| Euclidean(13,32) build | 280 k builds/s | trivially inside any fuel budget |

Caveats (honesty): the float-rotate baseline is a loop-invariant expression the JIT partially hoists, so 73 M overstates a real per-call matrix rotation; the fair claim is "rotor sandwich is roughly an order of magnitude more arithmetic than a specialised 2D matrix rotation, in exchange for uniform rotation/reflection/scale composition". Rational cost is irrelevant at pattern scale (≤ thousands of ops) and prohibitive inside inner simulation loops — hence the ranked, scoped recommendation.

## Integrator energy behaviour (harmonic oscillator, k=1, dt=0.05, 100 000 steps)
| Integrator | Final rel. energy error | Max rel. energy error | Interpretation |
|---|---|---|---|
| Explicit Euler | 2.7e108 | 2.7e108 | catastrophic, unconditional |
| Symplectic Euler (= W4) | 2.5e-2 | 2.6e-2 | bounded oscillation |
| Velocity Verlet | 3.8e-4 | 6.3e-4 | bounded, ~40× tighter than symplectic Euler |
| RK4 | 2.2e-5 | 2.2e-5 | smallest here, but error grows ~linearly with time (Established; Hairer et al.) — will overtake Verlet at long horizons |

## Accumulation exactness (3600 × ⅓)
Float sum: 1200.0000000000064 (error 6.4e-12). Rational sum: exactly `1200/1`. Conclusion in FINDINGS: rationals buy *exact equality*, not magnitude.
