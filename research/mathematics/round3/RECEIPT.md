# RECEIPT — SIMON-MATH-003

- **Lane / branch:** mathematics · `research/mathematics` (Rounds 1–2 preserved, untouched)
- **Tested code commit:** `4b2caa48929606876994112e0e8d696c37253371` (this receipt is a subsequent commit on the same branch; final head reported to Lucy separately)
- **Commission:** SIMON-005 Research Integration Register, Commission 3 (`F:/Projects/simon` @ `00b07a5`); intercom packet SIMON-MATH-003 (Lucy/Matthew)

## Commands & results (Node v24.19.0)
- `node --test research/mathematics/round3/field.test.mjs` → **12 pass, 0 fail** (~117 ms)
- `node research/mathematics/round3/bench.mjs` → SSA tape 0.80M pts/s vs tree-walk 0.29M on SDF scene; CSE case 17 nodes → 7 instructions, 3.10M vs 1.16M pts/s; dual gradient 0.13M vs FD 0.07M pts/s
- Regression: prior rounds `node --test research/mathematics/prototypes/prototypes.test.mjs research/mathematics/round2/compare.test.mjs` → **11 pass, 0 fail**

## Strongest results
1. One 19-operator primitive tree (sorts `S|V2|V3`, input ≤ 4 coords incl. time) expresses SDF scenes, 1-D control envelopes, animated warped fields and vector flow fields — verified against independent hand-written oracles, three evaluators (tree-walk, stack VM, SSA tape with structural CSE) in agreement, plus 120 seeded random-tree differential checks.
2. The register's `{kind:"circle"|"box"|…}` sketch is answered: named shapes belong as constructors expanding to primitives, not evaluator node kinds — per-domain kinds multiply across every evaluator and do not compose across domains (FINDINGS comparison table).
3. Differentiation is justified narrowly and measured: forward-dual scalar gradient, max error 4.4e-16 vs analytic (FD: 3.3e-9), ~2× faster than central FD; SDF gradient is a unit normal. No Jacobians, symbolic derivatives or reverse mode.
4. Stability is format-level: `len`=hypot (finite at 1e200 where naive formula overflows), constant `smin k`/`clamp` bounds, hard `NON_FINITE`/`DOMAIN` rejection — including `["const",1e999]` at the JSON boundary. Fuel for compiled forms is the static instruction count, known before evaluation.

## Limitations
- Node-only prototypes; in-kernel fuel weights in RECOMMENDATIONS are a proposal for Antigravity, not measured Simon fuel. Single-machine best-of-3 benchmarks — ratios are the evidence.
- Vector results allocate in tree/VM evaluators; tape CSE keys are structural strings (fine at the 512-node cap, quadratic in principle); dual-through-warp costs a full inner gradient per pass.
- `div` by a field reaching zero is a hard error by design; no forgiving `sdiv` prototyped (no workload required it).

## Handoff
Lucy reviews; Antigravity owns implementation. Graphics/music lanes may consume `round3/field.mjs` semantics via this branch at the tested commit above. No core files changed, no other worktrees touched, no paid API calls, no large downloads.
