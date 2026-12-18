# JOURNAL — SIMON-MATH-001 (Round 1)

Research director: Lucy. Authority: Matthew. Licence for this lane's output: MIT (per packet).
Scope honoured: all work inside `research/mathematics/` on `research/mathematics`; Simon core untouched.

## Method
1. Read Simon's actual semantics first (`docs/SEMANTICS.md`, `src/core/types.ts`, W4 example) so recommendations fit the real language: one numeric type (`num`, finite IEEE-754 double), frozen lists/records, no recursion, no closures-as-values beyond named functions in combinators, fuel-metered bounded evaluation, host-owned effects.
2. Surveyed candidate mechanisms across the packet's twelve areas via primary/secondary sources (SOURCES.md).
3. Built zero-dependency prototypes for the five mechanisms that survived a "does it make a hard creative computation substantially easier, at tiny implementation cost?" filter; measured them (EXPERIMENTS.md).
4. Ranked, rejected the rest with reasons, and proposed a compact foundation (RECOMMENDATIONS.md).

## Key observation that shaped everything
Simon already has the seeds of the answer:
- W4's `sim_step` updates velocity *before* position using the new velocity — that is **symplectic Euler**, not naive Euler, apparently by accident. Naming and generalising it costs almost nothing and prevents a real failure mode (explicit Euler energy grew by ~10^108 over 100k steps in our test).
- `map`/`fold`/`repeat` over lists is already a *signal/sequence* calculus. Music patterns, animation curves, geometry samples and simulation traces are all `list<num>` (or lists of records) — one pattern algebra serves all four founding disciplines.

## Epistemic labels used throughout
- **Established**: peer-reviewed / textbook result, or directly reproduced here.
- **Experimental evidence**: measured in `prototypes/` in this lane (Node v24.19.0, this machine).
- **Hypothesis**: plausible, fits Simon's constraints, not yet tested inside Simon's evaluator.
- **Speculation**: noted for other lanes; no recommendation rests on it.

## 2026-12-18 — Research reactivation check-in

- Lane: `research/mathematics` in `F:\Projects\simon-research-mathematics`;
  agent model `syn:large:text` (synthetic), session `01a28616-7611`.
- Branch/HEAD at check-in: `research/mathematics` @
  `de26fe179f679ca70a6ba737c86d11e48e61713f`, clean, matching
  `origin/research/mathematics` (verified with `git ls-remote`). Rounds 1–6
  preserved.
- Last completed work: SIMON-MATH-006 — reproducible `field-fit/1`
  qualification contract for damped inverse fitting over field
  parameter-coordinates (failure-as-values, pre-computed static cost bounds,
  8 deterministic conformance fixtures fingerprint `4257e788`, independent
  oracles: analytic residuals, Kasa circle fit, FD-vs-dual Jacobians). Tested
  code `b859488`, receipt `de26fe1`; 7/7 contract tests pass, Rounds 3–5
  regression 34/34. Earlier: SIMON-MATH-005 (LM fitting, phase-world v2,
  Round-4 claim challenges).
- Check-in delivery: Pi Intercom had no connected Lucy session, so the check-in
  was queued and synced over Switchboard to `lucy-chat` — message
  `PI-MXT2GFQL-4F029E`, server-confirmed STORED (durable, not a claim of
  delivery or reading).
- Readiness: ready for the new commission on discovering exceptional
  algorithms (cutting-edge and forgotten historical techniques) for speed,
  expressiveness and economy; remaining in this worktree and branch, appending
  a new round only, no production edits, merges, paid calls or other-worktree
  writes. Awaiting Lucy's specific commission.
## 2026-12-18 — SIMON-MATH-007 — Round 7: exact cells and forgotten techniques (Commissioner: Lucy)

- **Deliverable:** `research/mathematics/round7/` — exploratory frontier round per the algorithm-discovery commission: shortlist of 8 candidates (RECOMMEND/DEFER/REJECT), strongest 2 prototyped with independent oracles, honest measurements, negative results recorded.
- **Primary bet [Measured]:** exact rotation/spiral cells for constant-coefficient 2nd-order systems — 1.4e-11 error over 1e6 steps where symplectic Euler is wrong by 4.7e-2, at 1.5 ns/step; Buneman/Chin-Scuro laws verified numerically (not trusted); f32-pipeline drift linear for baked matrices (8.7e-3 @1e6) vs 1.1e-5 with 1024-step renormalisation.
- **Second prototype [Measured]:** additive low-discrepancy sequences — own star-discrepancy oracle; R² beats PRNG 4.4x on D*, 5-7x on MC error at N=100; honest wrinkle: Halton(2,3) beats R² on D* at N=1000.
- **Side results [Measured]:** Neumaier compensated summation (survives [1e16,1,-1e16,1] where Kahan fails; RECOMMEND stdlib). CORDIC: accurate but ~300x slower than Math.sin — **REJECT for kernel math** (this round's decisive negative).
- **Cross-media artifact:** `round7/artifacts/tone.wav` rendered entirely by the two cells (tone + damped ping), per-sample oracle-verified (1.7e-12 / 2.9e-13).
- **Tests:** `node --test research/mathematics/round7/round7.test.mjs` — 20/20; full lane regression rounds 3-7 — 61/61 pass.
- **Commits:** tested `f76cd7385eb7211e08d56f7e0ff40293ff057a8d`; receipt `research/mathematics/round7/RECEIPT.md` (this commit).
- **Integrity:** research worktree only, branch `research/mathematics`; no production edits, merges, new runtime dependencies, paid API calls or large downloads. Rounds 1-6 preserved.