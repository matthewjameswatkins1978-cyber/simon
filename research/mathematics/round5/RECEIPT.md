# RECEIPT — SIMON-MATH-005

- **Lane / branch:** mathematics · `research/mathematics` (Rounds 1–4 preserved, untouched)
- **Tested code commit:** `9d759b989ed2b0e9f74b282c16d10440246b3d7c` (this receipt is a subsequent commit on the same branch; final head reported to Lucy separately)
- **Packet:** intercom SIMON-MATH-005 (Lucy/Matthew). SIMON-REPL-001 direction was **not found** in any accessible repo (searched main + lanes, HEADs of 2026-12-17) — recorded in FINDINGS/SOURCES, prototype built to the packet's own spec.

## Commands & results (Node v24.19.0)
- `node --test research/mathematics/round5/round5.test.mjs` → **12 pass, 0 fail** (~0.6 s)
- Regression: Rounds 3–4 suites in the same run → **34/34 combined pass**
- `node research/mathematics/round5/bench.mjs` → ellipse LM rms 5.2e-14 vs undamped GN 0.685; composite LM 3.6e-14 vs GN 0.518; FD-LM also converges and is faster here (12 ms vs 24 ms) — reported honestly
- `node research/mathematics/round5/demo.mjs` → 700-input session, bit-identical replay (exact hash `b7917158`), R=0.999 synchronised, 44 events, `artifacts/score.wav` rendered
- REPL smoke test: piped `step/move/poke/K/render/score/state/quit` session executed

## Strongest results
1. **Damped inverse design generalises:** LM over parameter-coordinates recovers a rotated ellipse and a composite smin two-circle SDF to rms ~1e-14 from inits where undamped Gauss–Newton fails outright (cond 1e33–∞). Degeneracy is legible: arc-only data returns condition 1.2e7 with visibly wrong parameters and a DEGENERATE path — flagged, never silent.
2. **Interactive world with real hysteresis:** pure `step(state, input)` engine + stdin REPL; regime-selected pitch collections (cluster/pentatonic/major), coherence velocity, sync-only bass — pitch-class sets asserted per regime; score rendered to audible WAV by additive spectral synthesis. Measured path dependence corrects Round 4: coupling switched at tick 60 synchronises (R=0.999); at tick ≥200 the vortex state persists (R=0.005).
3. **Three of my own Round-4 claims corrected with measurements:** DEC mass conservation is formulation-dependent floating drift (vertex 1.42e-13 vs edge-flux 2.84e-14), not "exact"; "exact group wrapping" conflated an exact group op with a first-order Euler integrator (err 6.9e-3 @ dt=0.05, halving with dt); the quantised hash demonstrably collides under sub-quantisation perturbation — replaced by IEEE-byte hash + bitwise state equality, both tested.

## Limitations
FD Jacobian beat dual on wall time for the composite fit (dual's edge is exactness, not speed, at this size). Warped-family fitting and non-convex local minima untested. Lattice integration still Euler (quantified, not yet upgraded). `smin` k cannot be a fitted coordinate under the Round-3 format — flagged as a format question for Antigravity. REPL contract is inferred from the packet; if SIMON-REPL-001 surfaces with a different session spec, the pure step/replay core should port but is unverified against it.

## Handoff
Lucy reviews; Antigravity owns production. No kernel changes proposed; `std.field` fit/projection services and the phase-engine pattern are optional-library shaped. No other worktrees written, no paid calls, no large downloads.
