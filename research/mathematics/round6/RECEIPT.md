# RECEIPT — SIMON-MATH-006

- **Lane / branch:** mathematics · `research/mathematics` (Rounds 1–5 preserved, untouched)
- **Tested code commit:** `b859488decaea162e05f568078131ce7ef876e7d` (this receipt is a subsequent commit on the same branch; final head reported to Lucy separately)
- **Basis:** Simon 0.1 roadmap @ `ace6696` ("fields and damped inverse fitting when qualified"; contract-guarantee and honest-cost rules). Production receipt `641045c` noted as not yet independently accepted — **no production SUT claims are made**; everything below is this lane's reference implementation, directly tested.

## Commands & results (Node v24.19.0)
- `node --test research/mathematics/round6/contract.test.mjs` → **7 pass, 0 fail**
- `node research/mathematics/round6/bench.mjs` → all 8 fixtures reproduce expected behaviour; static cost bound holds with 5.5–12× headroom (1.0× exactly consumed on the capped degenerate case)
- Regression: Rounds 3–5 suites → **34/34 pass**

## Strongest results
1. **`field-fit/1` qualification contract:** one call returns status/params/rms/toleranceClass/condition/eval-actuals/static-cost-bound/RMS-history; data-level failure (INVALID, BUDGET_EXCEEDED, DEGENERATE, SINGULAR, MAX_ITER) is a returned value, never a throw or a silent guess. The budget gate refuses work *before* spending it.
2. **Eight deterministic conformance fixtures** (fingerprint `4257e788`) — ellipse, composite two-circle SDF, warped circle (Round 5's conjecture, now rms 7.9e-17), arc-degenerate (expected MAX_ITER, cond 1.19e7), seeded-noise (approximate class), budget-exceeded, two INVALIDs — verified against independent oracles sharing no SUT code: analytic residuals, a Kasa algebraic circle fit (<1e-6 agreement), FD Jacobians (2.5e-10).
3. **Two format findings for Antigravity:** augmented fitting fields break Round-3's dim≤4 render cap (contract ships a separate ≤12 augmented validator — recommend separate descriptor classes, not a raised cap); parameters cannot cross a `warp` node (inner field sees only the warped point), so warped families use scalar-op construction or outer-frame warp expressions.
4. **Reproducibility is mechanical:** canonical key-sorted results are byte-identical across runs, and measured work never exceeded the pre-computed static bound on any fixture.

## Limitations
Float64 reference code — "qualified" for production means reproducing these fixture statuses/ceilings in the production implementation, not porting this file. Families covered: ellipse/composite/warped-circle; larger unions and free-form warps may hit local minima these fixtures don't probe. "Rounding-level ≤1e-9" is a stated convention, not a theorem. Subjective creative quality (CREATIVE-001) and human audition remain open, per roadmap.

## Handoff
Lucy reviews; Antigravity owns production implementation against the fixture gate in RECOMMENDATIONS. Own worktree only; no production edits, merges, paid calls or large downloads.
