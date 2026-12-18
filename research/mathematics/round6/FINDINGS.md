# FINDINGS — SIMON-MATH-006: reproducible mathematical contracts for inverse design

Context: Simon 0.1 roadmap (ace6696) lists "fields and damped inverse fitting **when
qualified**" as optional-library material and requires contract guarantees that
distinguish type validity, fixture checks, verified invariants and unknowns, with
static costs only when defensible. This round supplies that qualification package
for the Round 3–5 field/fitting work. The latest production receipt (641045c,
REPL-002C) is **not yet independently accepted** per the roadmap; nothing here
claims anything about the production SUT — all results are this lane's reference
implementation, tested directly. Labels: **[Proof] / [Measured] / [Conjecture]**.

## The contract (`field-fit/1`)
`contract.mjs` is a reference implementation of the proposed host service. One call
takes a serialised augmented field tree, targets, initial parameters, optional
parameter bounds and a budget, and returns a frozen result that always carries:
`status`, `params`, `rms`, `toleranceClass` (`rounding-level` ≤1e-9 vs
`approximate`), JᵀJ `condition`, iteration/eval actuals, the pre-computed static
cost bound, and the RMS history. Data-level failure is a **returned value**
(`INVALID`, `BUDGET_EXCEEDED`, `DEGENERATE`, `SINGULAR`, `MAX_ITER`), never a throw
and never a silent approximate answer dressed as exact — the roadmap's
exact-vs-tolerance distinction made mechanical.

## Qualification results (8 fixtures, all reproduced)
| Fixture | Outcome (measured) |
|---|---|
| ellipse-full | CONVERGED, rms 5.2e-14, cond 6.7, params to <1e-5 (modulo ellipse symmetry) |
| composite-two-circle | CONVERGED, rms 1.6e-13, cond 4.6; oracle (direct SDF) agrees 1.6e-13 |
| warped-circle | CONVERGED, rms 7.9e-17 in 5 iterations — Round 5's warped-family conjecture, now measured |
| ellipse-arc-degenerate | MAX_ITER with cond 1.19e7 — expected-status fixture: degeneracy is *detected behaviour*, not an accident |
| ellipse-noisy (seeded) | CONVERGED `approximate`, rms 6.5e-3 ≈ noise floor, centre within tolerance |
| ellipse-budget-exceeded | BUDGET_EXCEEDED before spending (gate checks the known next-Jacobian cost) |
| invalid target / invalid field | INVALID with codes, zero fitting work |

**[Measured]** Static cost bounds are defensible, not decorative: the bound
(iterations × targets × total coords, plus bounded damping retries) held on every
fixture with 5.5–12× headroom on convergent cases (1.0× — exactly consumed — on
the iteration-capped degenerate case, which is what a bound should do there).
**[Measured]** Independent oracles, sharing no code with the SUT, confirm the fits:
analytic ellipse/composite residuals at the fitted parameters match the contract's
rms; a Kasa algebraic circle fit (a different algorithm) agrees to <1e-6; dual vs
FD Jacobians agree to 2.5e-10 max difference.
**[Measured]** Reproducibility: identical inputs give byte-identical canonical
(key-sorted) results; fixtures carry a fingerprint (`4257e788`) so any fixture drift
is visible in review. Fingerprints are evidence, not proof (Round 5 lesson applied).

## Two genuine format findings (for Antigravity)
1. **Augmented fields break the Round-3 dimension cap.** Render fields cap input
   dimension at 4; fitting fields need point+parameter coordinates (6–8 here).
   The contract therefore ships its own validator (`validate_aug.mjs`, cap 12,
   same sort rules). Production decision needed: augmented fitting descriptors are
   a **separate descriptor class** from render fields — do not raise the render
   cap to accommodate them.
2. **Parameters cannot cross a `warp` node.** The inner field of a warp sees only
   the warped point, so warp amplitudes/centres placed in parameter coordinates are
   invisible inside. Warped families must be built from scalar ops (as the
   warped-circle fixture is) or the warp's own vector expression must reference
   parameter coordinates from *outside* the warp (it can: the warp point expression
   is evaluated in the outer coordinate frame — this works today and is the
   recommended idiom; only inner-field parameters are impossible).

## What qualification does not show
The reference implementation is Node research code; a production (TypeScript,
in-kernel or host) implementation earns "qualified" only by reproducing these
fixture statuses/ceilings itself — the fixtures, not this code, are the contract.
Human-facing quality (does a fitted shape *look* right in Toolglass/Glass '78) is
CREATIVE-001 territory and untested here.
