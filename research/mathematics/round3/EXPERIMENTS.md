# EXPERIMENTS — SIMON-MATH-003

Environment: Node v24.19.0, Windows, this machine. Zero dependencies.
Reproduce:
```
node --test research/mathematics/round3/field.test.mjs
node research/mathematics/round3/bench.mjs
node --test research/mathematics/prototypes/prototypes.test.mjs research/mathematics/round2/compare.test.mjs  # prior rounds, regression
```

## Tests — 12/12 pass (~117 ms); prior rounds 11/11 pass
| Test | Evidence |
|---|---|
| SDF scene vs direct oracle, 441 grid points × 3 evaluators | tree = stack-VM = SSA tape = hand-written formula |
| Vector flow field (x,y,t) vs oracle | all 3 evaluators agree, 3 points incl. negative coords |
| Warp = displaced circle | composition semantics vs oracle, all evaluators |
| 1-D envelope vs piecewise oracle | music/visual control shares the format |
| Dual gradient vs analytic | exact to 1e-12 test tolerance; FD error >100× dual error in-test |
| SDF gradient at (1.3,−0.2) | exactly (1, 0), unit length — usable as a normal |
| `len(1e200,1e200)` | finite via hypot; naive formula = Infinity (asserted both) |
| exp-overflow, div-by-0, sqrt(−1) | `NON_FINITE`/`DOMAIN` errors in tree and tape; never silent |
| Bounds | depth 60 chain → `TOO_DEEP`; 599-node balanced tree → `TOO_MANY_NODES`; fuel 3 → `FUEL`; coord/sort/unknown-op/bad-JSON/`1e999`-const rejections |
| JSON round-trip | serialised tree re-parses and evaluates identically; trees frozen |
| CSE | `mul(shared, shared)`: 17 nodes → tape instructions < nodes, result identical |
| Seeded random trees (splitmix, seed fixed in source) | 60 trees × 2 points: tree = VM = tape, 120 checks |

## Gradient accuracy (200 seeded points, f = x²y + sin x − y³/3)
Max dual error **4.44e-16**; max central-FD (h=1e-4) error **3.34e-9**. FD also costs
2 evaluations per coordinate; dual costs 1 dual pass per coordinate (~2× cheaper, below).

## Benchmarks — best of 3 rounds, 65 536-point grid (256×256), indicative
| Field | Tree-walk | Stack VM | SSA tape (CSE) |
|---|---|---|---|
| SDF scene (37 nodes) | 0.29M pts/s | 0.56M (37 instr) | **0.80M (23 instr)** |
| Shared subexpr (17 nodes) | 1.16M pts/s | — | **3.10M (7 instr)** |
| Warped animated (x,y,t) (33 nodes) | 0.38M pts/s | 0.43M (34 instr) | **0.71M (21 instr)** |
| SDF gradient (2 coords) | dual **0.13M pts/s** | central FD 0.07M pts/s | — |

Serialisation: SDF tree = 380 B JSON / 37 nodes; shared field = 167 B / 17 nodes.

Caveats: single machine, JIT-warm, best-of-3 — ratios are the evidence, not absolute
rates. The shared-subexpression case is deliberately CSE-favourable (it is the case
procedural fields hit constantly: repeated noise/mirror subterms); the SDF scene has
little sharing and still gains 2.7× from tape compilation alone.
