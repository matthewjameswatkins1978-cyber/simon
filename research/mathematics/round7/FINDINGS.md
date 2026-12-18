# SIMON-MATH-007 — Round 7 Findings: forgotten algorithms, exact cells, and one honest negative

Scope: exploratory frontier per commission SIMON-MATH-007. Prototypes in this
directory (`osc.mjs`, `lds.mjs`, `compsum.mjs`, `cordic.mjs`), tests in
`round7.test.mjs` (20/20), measurements in `bench.mjs` + `demo.mjs`
artifacts. All [Measured] numbers come from this machine (Node v24.19.0) and
are reproducible via the commands in RECEIPT.md.

## The shortlist (8 candidates, with verdicts)

| # | Candidate | Verdict | One-line reason |
|---|-----------|---------|-----------------|
| 1 | **Exact rotation/spiral cells** for linear 2nd-order systems (Buneman 1967 → Chin–Scuro 2004 → modern exponential integrators) | **RECOMMEND (primary bet)** | One primitive, four media; exactness to rounding at 1.5 ns/step |
| 2 | **Additive low-discrepancy sequences** (Weyl 1916 → Roberts R² 2018) | **RECOMMEND** | PRNG-cost sampling with 4–7× better convergence |
| 3 | **Compensated summation** (Kahan 1965, Neumaier 1974) | **RECOMMEND (stdlib)** | Correct at ~2× naive cost; survives cases Kahan fails |
| 4 | **CORDIC** (Volder 1959) | **REJECT for kernel math** [Measured] | Accurate to 1e-15 but ~300× slower than `Math.sin` on modern JIT |
| 5 | Wave digital filters (Fettweis 1986) | **DEFER** | Same rotation structure as #1 but filters only; revisit if Simon grows a synth core |
| 6 | 2D projective geometric algebra rotors | **DEFER (adopt the rotor, not the algebra)** | The 2×2 cell *is* the rotor; full GA is a language-level question for Antigravity |
| 7 | Wavelets beyond Haar (CDF/dual-tree) | **REJECT again** | Round 4 already showed Haar's limits; smooth bases add transform state with no cross-media win identified |
| 8 | DDA / forward-difference plotting (Bresenham 1965 lineage) | **DEFER** | Interesting if Simon ever rasterises; no live deliverable this round |

## Prototype A: the exact rotation/spiral cell

**The mechanism.** Kick-drift leapfrog divides a harmonic oscillator into
`v' = v − ω²x dt; x' = x + v' dt`. Buneman's law (verified here [Measured],
not trusted): the map is *exactly a rotation* of the (x, v/w) plane by
`θ_w = 2 asin(ω dt / 2)`. Chin–Scuro (2004) generalise: every symplectic
integrator has exact closed-form evolution with a *modified* frequency. So
instead of approximating θ with ω dt and paying phase error forever, bake
the exact θ into two constants `c, s` — the result steps the system *exactly*
(to rounding) with 4 multiplies and 2 adds, vs. 4 epsilon-order error for
leapfrog and O(dt⁴·t) for RK4.

Damping (underdamped 0 ≤ γ < ω₀) turns the rotation into a spiral:
`(x,y)' = e^(−γdt)·R(ω_d dt)·(x,y)` with `y = (v+γx)/ω_d`. Same cost, still exact.

**Where it lands in Simon** (one object, four media):
- **simulation**: stable oscillators, spring-damper aggregates, phase-locked lattices — infinite-time exactness kills the "sim explodes after an hour" class of bug;
- **animation**: springs/secondary motion/phase accumulators — no per-frame error budget needed;
- **audio**: quadrature sine oscillators with free sin+cos (stereo/FM/phase-distortion), damped resonator pings — replaces per-sample `Math.sin` + decay multiply;
- **graphics**: repeated planar rotation of vertices/camera orbits — rotation composition with bounded drift.

### Measured results (reproduce with `bench.mjs` / `round7.test.mjs`)

Accuracy over **1,000,000 steps** (ω=1, dt=0.01 ≈ 1,591 periods), f64:

| Method | max |x − exact| | max radius drift | ns/step [Measured] |
|---|---|---|---|
| **rotation cell** | **1.445e-11** | **1.442e-11** | **1.54** |
| symplectic Euler | 4.665e-2 | 2.509e-3 | 3.55 |
| velocity Verlet | 4.166e-2 | 1.25e-8 | (≈ symplectic class) |
| RK4 | 8.332e-7 | 6.944e-9 | 34.9 |
| explicit Euler | 5.2e21 (diverges) | — | — |
| naive 2nd-order recurrence | 1.442e-9 | (envelope drifts) | 2.9 |
| phase accumulator + `Math.sin` | — (oracle) | — | 0.73 |

[Measured] The cell is **~3,000,000× more accurate** than symplectic Euler and
**~57,000×** than RK4 *at 22× lower per-step cost than RK4*. Explicit Euler
diverging to 5e21 is included as the anti-baseline. The naive direct-form
sine recurrence survives 1e6 f64 steps at 1.4e-9 error [Measured] — a good
caution that "unstable" ≠ "breaks in a demo", which is exactly why
long-horizon tests matter.

**The historical law, verified not trusted** [Measured]:
- velocity-Verlet trajectory = rotation by `2 asin(ω dt/2)` to 5.8e-13 over 100k steps;
- kick-drift with corrected frequency `ω' = 2 sin(ω dt/2)/dt` = exact position lattice to 1.5e-12 — *provided* the initial velocity sits on the staggered half-step lattice (`v₀ = 2 sin²(θ/2)/dt`), the subtlety Buneman's paper warns about and this round rediscovered the hard way (see EXPERIMENTS.md).

**float32 pipelines** [Measured] (baked matrix = `fround(c), fround(s)` reused 1e6 steps):
- baked matrix: radius drift grows *linearly*: 8.7e-4 at 1e5 steps, 8.7e-3 at 1e6 — extrapolating to minutes of audio (~1e7 samples) → double-digit % amplitude error [Conjecture from measured linear law];
- same cell + rescale every 1024 steps (6 flops amortised): 1.07e-5 **at every horizon** — 810× better at 1e6.

This is the practical upgrade path for Simon kernels that ever ship fixed-
precision or WASM pipelines: the *math of the cell remains exact*; only the
carrier needs periodic renormalisation.

**Damped case** [Measured]: 500k steps vs analytic underdamped solution:
max error 6.6e-14 (γ=0.05, ω₀=1).

**Cross-media demo** (`demo.mjs` → `artifacts/tone.wav`): a 2 s audio artifact
(176,444-byte 16-bit PCM) rendered *entirely* by the two cells — 440 Hz tone
(undamped cell, max sample error 1.7e-12 vs `Math.cos` oracle) and 880 Hz
damped ping (spiral cell, γ=3, max error 2.9e-13 vs analytic envelope). The
same object with `dt = 1/60` steps the animation-lane spring with identical
guarantees — visual symmetry orbit, Lissajous figures, and camera orbits are
the same cell with different θ.

### Limitations (honest)
- The cell is **exact only for constant coefficients**. Time-varying ω(t) or nonlinear forces need splitting (exact part + kick), which is precisely the modern exponential-integrator reading of Buneman/Chin–Scuro; that extension is recommended but NOT prototyped here beyond the constant-coefficient case.
- Coupled systems (e.g. two oscillators with a weak coupling) are sums of cells plus interaction kicks — Round 4's phase-lattice world can adopt this unchanged where its springs are equal-frequency, but a chain of *different* frequencies loses exactness.
- Overdamped/critically-damped (γ ≥ ω₀) rejected at construction (`exactDampedOscillator` throws); a real API should return a non-exact fallback or explicit error code (Round 6 style), not throw.
- Fixed dt: the baked c, s are per-(ω, dt) constants; changing dt live requires re-baking (cheap: 2 trig calls).

## Prototype B: additive low-discrepancy sequences

**The mechanism.** Weyl (1916): `frac(n·α)` for irrational α fills [0,1)
uniformly. Roberts (2018) generalised the golden-ratio trick: R² uses
α₁ = 1/ρ, α₂ = 1/ρ² (ρ = plastic constant 1.32471795…) for cheap 2-D
low-discrepancy. The index form is one multiply per axis; the incremental
form is **one add per sample** — the cheapest possible deterministic sampler,
and seedable by offset (like a PRNG, unlike Halton).

**Independent oracle** (not the blog's images): exact star discrepancy sweep
(closed-box definition, sup over all corner candidates — implemented in
`lds.mjs`, verified on toy point sets with known D*), plus Monte-Carlo
integration of `f = 1/((x+2)(y+2))` (exact value ln(1.5)²).

[Measured] star discrepancy D*:

| N | R² | Halton(2,3) | splitmix PRNG |
|---|------|------|------|
| 100 | **0.0278** | 0.0502 | 0.1253 |
| 1000 | 0.00802 | **0.00685** | 0.0350 |

[Measured] Monte-Carlo absolute error (smooth integrand):

| N | R² | Halton(2,3) | PRNG |
|---|------|------|------|
| 100 | **5.5e-4** | 1.3e-3 | 4.3e-3 |
| 1000 | **4.9e-5** | 1.6e-4 | 1.2e-4 |
| 10000 | **4.0e-6** | 2.6e-5 | 2.7e-4 |

Honest wrinkles: (1) Halton(2,3) *beats* R² on star discrepancy at N=1000
(though R² wins at N=100 and wins MC everywhere measured) — the R² pitch is
cost and seedability, not universal discrepancy supremacy; (2) the R²
advantage shrinks on this smooth separable integrand at N=1000 to ~2.4× vs
PRNG. [Measured] generation cost: R² index 4.4 ns/sample, incremental
12.7 ns (allocation-dominated), Halton 48.6 ns, PRNG 11.9 ns.

**Where it lands in Simon**: `rand`-like surfaces in graphics (supersampling
jitter, dithering), stratified Monte-Carlo in simulation (area/expectation
estimates), music (deterministic texture clouds, reproducible scrambling —
the seed *is* the start index, so time-offsetting a texture is 
free), test-vector generation (deterministic coverage-probing inputs).

Recommendation: expose `sample.lowdisc(k, seed)` alongside `sample.random` —
same call shape, additive cost, better convergence for anything
integration-like. For kernels that only need scatter (dither, white-noise
grain), the PRNG remains appropriate; low-discrepancy *hurts* perceptual
randomness (structure is audible/visible).

## Side result 1: compensated summation (RECOMMEND, stdlib)

[Measured] catastrophic case `[1e16, 1, −1e16, 1]` (true sum 2): naive → 1,
**Kahan → 1 (fails — its documented blind spot when a new term dominates)**,
Neumaier → 2. On a 200k-term adversarial anchored stream, Neumaier matches
the pairwise oracle to 4.4e-16 absolute while plain summation is 3.8e-14 off.
Cost on this machine: naive 3.27 ns/elem, Neumaier 6.63 ns/elem (~2×; the
inlined-loop variant hit near-parity in one bench configuration, so treat
the 2× as the honest upper bound). Recommendation: Simon stdlib `sum`
should be Neumaier-compensated by default — the error class it removes
(silent low-order loss over long media streams: audio mixing, energy
integration, RMS) is exactly the class that corrupts long simulations
invisibly.

## Side result 2: CORDIC (REJECT for kernel math — decisive)

[Measured] Our fixed-point-free double-precision CORDIC (52 iterations,
precomputed tables) is *accurate* (max err 1e-15 over 5,000 angles) but costs
~360 ns/call vs `Math.sin` at ~1.2 ns/call — **~300× slower** on a modern
JIT with hardware transcendental intrinsics. The historical reasons CORDIC
won (no multiplier, no FPU, no ROM for tables) are gone in every target
Simon has (JS engines, WASM with SIMD, GPUs). Keep it in the research
register as the archetypal "forgotten technique correctly forgotten for new
hardware"; revisit only if Simon ever targets an FPU-less microcontroller.
This round's prediction ("maybe 20–40× slower") was *wrong by an order of
magnitude in CORDIC's favour being even smaller than expected* — recorded
here as a negative result about predictions, not just algorithms.

## Negative / cautionary results (all [Measured])

1. **Explicit Euler is worse than folklore says**: e^{t·ω²dt/2} growth reached 5e21 in 1e6 steps — at Simon-relevant horizons nothing short of structure-preserving methods stay finite.
2. **Attacking oracle bugs first**: two of this round's "prototype failures" (damped cell, kick-drift law) were actually *oracle* failures — wrong analytic solution (missing γ/w_d sine term) and missing Buneman staggering. Both were resolved by independent verification (RK4 cross-check, staggered-lattice derivation). Lesson for the fixture-driven contract work of Round 6: keep multiple oracles.
3. **Naive direct-form oscillator is fine at f64 for a million steps** (1.4e-9) — some "classic wisdom" about Goertzel-style recurrences only bites at fixed precision or very long horizons; the renormalised cell's advantage there is ~100×, growing linearly* with horizon (*linear growth measured over two horizons).
4. **MathJIT hardware sin is nearly free** — abstract math APIs should not route per-sample trig through disk-table emulation (an old proposal sketch in the research register did exactly that).

## What this round deliberately did NOT do

- No time-varying-coefficient cells (exponential integrators proper) — next round candidate.
- No integration of cells into the Round 3 field-tree format (format change needs Antigravity buy-in; sketch in RECOMMENDATIONS.md).
- No Web Audio/WASM fixed-point implementation — f32 emulation via `Math.fround` is the evidence ceiling here.
- Full geometric algebra, wave digital filters, DDA: deferred, with reasons recorded in the shortlist.

## Fingerprint / provenance

All code original; algorithms from public primary literature (see SOURCES.md);
no code copied; zero runtime dependencies; MIT-compatible per lane license.
