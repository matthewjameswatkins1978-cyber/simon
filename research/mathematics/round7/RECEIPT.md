# RECEIPT — SIMON-MATH-007 (Round 7: forgotten techniques, exact cells)

- **Lane / branch:** mathematics · `research/mathematics` (Rounds 1–6 preserved, untouched)
- **Tested code commit:** `f76cd7385eb7211e08d56f7e0ff40293ff057a8d` (this receipt is a subsequent commit on the same branch; final head reported to Lucy separately)
- **Basis:** commission packet `job-20261218-18632eae` / SIMON-MATH-007 in `F:\Projects\simon-research-commissions\mathematics.md`: high-exploratory mathematics with forgotten historical techniques; shortlist 5–8, prototype strongest 1–2, honest measurements, negative results welcome, no large framework. **No SUT claims** — everything below is this lane's reference implementation, directly tested.

## Commands & results (Node v24.19.0)
- `node --test research/mathematics/round7/round7.test.mjs` → **20 pass, 0 fail** (accuracy oracles, historical laws, f32 drift, discrepancy/MC, seeded streams, CORDIC accuracy)
- Full lane regression: `node --test research/mathematics/round3/field.test.mjs research/mathematics/round4/spikes.test.mjs research/mathematics/round5/round5.test.mjs research/mathematics/round6/contract.test.mjs research/mathematics/round7/round7.test.mjs` → **61/61 pass**
- `node research/mathematics/round7/bench.mjs` → all FINDINGS.md numbers reproducible
- `node research/mathematics/round7/demo.mjs` → artifacts regenerated: `tone.wav` (176,444 bytes) + `tone-metrics.json` (tone 1.7e-12, ping 2.9e-13 max cell error vs oracles)

## Strongest results
1. **Exact rotation/spiral cells** (`osc.mjs`): constant-coefficient 2nd-order systems step *exactly* to rounding — 1.445e-11 position error after 1e6 steps (≈1,591 periods) vs 4.7e-2 symplectic Euler, 8.3e-7 RK4 (at 34.9 vs 1.5 ns/step). Damped case 6.6e-14 over 500k steps. Both historical laws (Buneman rotation / Chin–Scuro closed form; velocity-Verlet = rotation by 2·asin(ωdt/2)) **verified not trusted**: 5.8e-13 / 1.5e-12 [Measured], including the staggered-velocity subtlety.
2. **f32 pipeline evidence** [Measured]: baked rotation matrix drifts linearly (8.7e-4 @1e5 → 8.7e-3 @1e6 steps); +renormalisation every 1024 steps holds 1.07e-5 at every horizon (810× better) — the practical upgrade path for fixed-precision kernels.
3. **Additive low-discrepancy** (`lds.mjs`): own star-discrepancy oracle (validated on hand-computed cases) + MC oracle; R² beats PRNG 4.4× on D* and 5–7× on MC error at N=100, at PRNG cost. **Honest wrinkle [Measured]:** Halton(2,3) beats R² on D* at N=1000 — recorded against the popular claim.
4. **Compensated summation** (`compsum.mjs`): Neumaier survives `[1e16, 1, −1e16, 1]` where naive and Kahan both fail; matches pairwise oracle to 4.4e-16; ~2× cost ceiling.
5. **CORDIC negative result** (`cordic.mjs`) [Measured]: accurate (1e-15) but 360 ns/call vs `Math.sin` 1.2 ns/call — **~300× slower; REJECT for kernel math** on all current Simon targets.
6. **Cross-media proof:** `artifacts/tone.wav` rendered *entirely* by the two cells (tone + damped ping), per-sample oracle-verified; same object serves simulation/animation/graphics with different `dt`.

## Verdicts (shortlist of 8, in FINDINGS.md)
RECOMMEND: rotation/spiral cells (primary bet), additive low-discrepancy sequences, Neumaier-compensated `sum`. REJECT: CORDIC (kernel math), smooth wavelets (again). DEFER: wave digital filters, full 2D GA (adopt the rotor concept), DDA.

## Limitations
Exact only for constant coefficients (time-varying = next round's exponential-integrator work). Overdamped γ≥ω₀ currently throws (should be an explicit error code per Round 6 discipline). Coupled detuned lattices lose exactness. `Math.fround` emulates f32 pipelines on an f64 machine (drift faithful, latency favourable). Timings single-machine comparative. Halton-vs-R² and MC-vs-PRNG margins are integrand- and seed-dependent; oracles and seeds are pinned in the tests.

## Handoff
Lucy reviews; Antigravity owns production decisions (rotor node format question R5; `sample.lowdisc`, compensated `sum`, cell API sketch in RECOMMENDATIONS.md). Own worktree only; no production edits, merges, paid calls or large downloads.
