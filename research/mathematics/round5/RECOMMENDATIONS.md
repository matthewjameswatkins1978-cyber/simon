# RECOMMENDATIONS — SIMON-MATH-005

For Antigravity / production consideration. Optional libraries only; no kernel changes.

## Adopt
1. **`std.field` inverse services with LM damping and legible failure.** Specify:
   `fit(field, paramCoords, targets, init) -> { params, rms, status, condition,
   history }` with dual Jacobian default, FD cross-check, bounded iterations/retries.
   Status (`DEGENERATE` etc.) is part of the API, so tools can show "under-determined"
   instead of presenting wrong parameters confidently. Ellipse + composite-SDF
   families are the conformance cases; arc-only ellipse is the degeneracy fixture.
2. **Phase-lattice engine as an interactive-library pattern:** pure
   `step(state, input)` + input-log replay + ASCII/host rendering, regime-driven
   musical mappings (pitch collection by R, coherence velocity, sync-only bass).
   Expose R and *switch timing* as first-class controls — hysteresis (measured) means
   coupling history is a creative parameter, not an implementation detail.
3. **Claim hygiene as library spec:** conservation statements carry formulation +
   measured tolerance (edge-flux preferred); determinism claims use bitwise state
   equality, with hashes labelled as evidence; integrator statements name order and
   regime. These three corrections cost nothing and prevent Round-4-style overclaims
   from reaching users.
4. **Spectral (additive) rendering for field/oscillator scores** when audio output is
   wanted; keep Haar for edges/transients only (Round 4 evidence, now applied).

## Format question for Antigravity (flagged, not decided here)
`smin` blend radius k as a *parameter coordinate* would make composite fitting
fully general but changes the Round-3 node contract (k is currently a checked
constant, deliberately, for stability). Options: (a) keep constant k (status quo,
fit holds k fixed — works), (b) add a `sminf` node with field-valued k plus a
positivity guard. Recommend (a) until a design case needs fitted blend radii.

## Reject / defer
- Shipping undamped Gauss–Newton anywhere: measured failure on both families.
- Presenting fitted parameters without condition/status: measured arc-only trap.
- Larger oscillator worlds or human-play claims: the prototype is a replayed-input
  research engine (0.04–0.07 ms/tick at 12×12); game feel is a host concern.

## Limitations
Fits demonstrated on ellipse/composite families with known target generation;
warped families and local minima are conjecture. Phase integration is still Euler —
the challenge quantifies it but RK/symplectic stepping for the lattice is future
work (bounded: phase-only systems admit exact per-step rotation only when θ̇ is
frozen; a midpoint rule is the honest next step). WAV rendering is 10 s-capped
mono 22.05 kHz. REPL direction document (SIMON-REPL-001) was unavailable; if it
specifies a different session contract, `world2`'s pure step/replay core should
port directly, but that is unverified.
