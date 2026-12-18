# SIMON-MATH-007 — Round 7 Recommendations

Verdicts: RECOMMEND (rotate cell), RECOMMEND (low-discrepancy), RECOMMEND
(compensated sum), REJECT (CORDIC for kernel math), DEFER (WDF, GA algebra,
DDA, CDF wavelets). Evidence in FINDINGS.md; commands in RECEIPT.md.

## R1. Adopt the exact rotation/spiral cell as Simon's core oscillator primitive

One object, four media (see FINDINGS. Where it lands): it is exact to
rounding at 1e6-step horizons where every classical baseline is wrong by
orders of magnitude, and costs 1.5 ns/step [Measured].

**Friendly Simon API sketch** (implementation decision is Antigravity's):

```
osc = osc({ freq: 440, decay: 0, amp: 0.2 })  // or { omega, gamma, dt }
osc.next()     -> { x, v }   // simulation/animation step
osc.sample()   -> sin        // audio: quadrature state, free cos via osc.cos()
osc.damped({ freq: 880, decay: 3 })
```

Design constraints from the measurements:
- `decay` must satisfy 0 ≤ decay < omega (reject with explicit error code — see R4);
- expose the periodic renormalisation *switch* (renormEvery), not a second API: default ON at every ~1024 steps costs ~6 flops amortised and bounds f32-pipeline drift at 1e-5 instead of ~1e-2 [Measured];
- changing `freq` live re-bakes two constants (2 trig calls) — structure-preserving live modulation keeps *local* exactness even though each re-bake ends a constant-coefficient era;
- the four media differ only in `dt` and interpretation — keep ONE implementation.

**Kernel guidance**: for languages like Simon that compile field/ensemble
programs, add compile-time answer for "linear second-order subsystem with
constant coefficients" → emit a rotation cell; this is exactly the
exponential-integrator idea with the geometric content made explicit.

## R2. Verify, then adopt, Buneman's corrected-frequency trick in existing Simon-world code

If any shipped Simon world still steps harmonic springs with kick-drift
leapfrog (the PhaseWorld family did), two zero-risk fixes exist:
1. feed it the corrected frequency `2 sin(ω dt/2)/dt` (measurably exact lattice);
2. or move to the baked cell outright.
Both verified to ~1e-12 [Measured] over 100k steps. NOTE the staggering
subtlety: velocities live on the half-step lattice; init for an exact
cos(n·ωdt) trajectory is v₀ = 2 sin²(θ/2)/dt, not 0. This bit us twice
(see EXPERIMENTS.md); it will bite Simon users too — the API should hide it.

## R3. Add `sample.lowdisc(k)` (additive recurrence) next to any random-surface primitive

2-D star discrepancy 4.4× better than PRNG at N=1000, MC integration error
5×–7× better at N=100, one add per sample in incremental form, freely
seedable by index [Measured]. Use cases: supersampling jitter, stratified MC
estimates, deterministic texture clouds, coverage-probing test vectors. Do
NOT use it where perceptual randomness matters (white noise, dither where
structure would be audible/visible).

## R4. Make stdlib `sum` Neumaier-compensated

Long media streams are exactly where naive summation silently loses
low-order terms. Neumaier is 2× the flops at worst [Measured], survives the
`[1e16, 1, −1e16, 1]` class that Kahan does not, and matches a pairwise
oracle to 4.4e-16. If a sum reducer ever lands in the Simon standard
library, it should be Neumaier by default. (Round 6's contract philosophy
applies: NaN/Inf handling and empty-input semantics become qualification
fixtures.)

## R5. Rotate-cell as a Round-17 field-tree format question (Antigravity)

Round 3's field trees are *static* expressions. The rotation cell is the
first *stateful periodic* primitive this lane has vetted. Two options:
- (a) a `rotor` node with **baked** (c, s) constants — fits the existing
  node-constant model, zero new format rules, exact;
- (b) a `step { osc }` combinator holding cell state — a format extension
  (new: per-node mutable state + state fingerprinting for Round 5's
  replay/verification protocol).
Recommend: prototype (a) first (pure, imprint-friendly), defer (b) until a
round shows a program that materially needs state, per the small-kernel doctrine.

## R6. CORDIC — do not adopt; keep as a research-register note

300× slower than `Math.sin` [Measured]; the historical constraints that
motivated it no longer exist on any current Simon target. Immutable reject
unless Simon targets an FPU-less microcontroller someday.

## R7. Next-round candidates, in order (this lane's queue)

1. **Time-varying/exponential integrator cells** — exact sub-step + kick for
   programs like `x'' = −ω²x + f(x,t)`; the natural continuation of the
   primary bet, with a strong modern literature (Hochbruck–Ostermann).
2. **Coupled cell networks** — identical-frequency lattices stay exact;
   detuned chains need splitting analysis; would upgrade Round 4's
   PhaseWorld honesty claims.
3. **Rotation-cell audio kernels** — quadrature FM, phase-distortion
   synthesis, exact decays; demo exists already, productionise only with
   the music lane's involvement (option: WDF round if a synth core is
   wanted).
4. **Low-discrepancy in graphics supersampling** — paired with the graphics
   lane's dither/AA work.
