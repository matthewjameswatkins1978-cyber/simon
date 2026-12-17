# RECEIPT — SIMON-MATH-004

- **Lane / branch:** mathematics · `research/mathematics` (Rounds 1–3 preserved, untouched)
- **Tested code commit:** `b3614d35f96330e84b21e7f772bb6357284dc3ef` (this receipt is a subsequent commit on the same branch; final head reported to Lucy separately)
- **Packet:** intercom SIMON-MATH-004 (Lucy/Matthew) — exploratory frontier, own hypotheses, negative results welcome

## Commands & results (Node v24.19.0)
- `node --test research/mathematics/round4/spikes.test.mjs` → **10 pass, 0 fail** (~200 ms)
- `node research/mathematics/round4/bench.mjs` → DEC heat 14.3 ms (33×33×500); Haar SDF image top-5% relErr 0.097 vs approx-only 0.259; fitCircle exact in 4 iters; phase world R: K=0 0.066 / K=4 0.012 / K=10 0.999
- `node research/mathematics/round4/demo.mjs` → frames 0/300/599 SVG + score.json (19 exact-rational events), world hash `1e67281b`
- Regression: Rounds 1–3 suites → **23 pass, 0 fail**

## Strongest results
1. **Inverse design for free (Spike C):** slicing Round-3's dual gradient at *parameter coordinates* `(x,y,cx,cy,r)` yields a Gauss–Newton Jacobian with no symbolic machinery — circle parameters recovered to 9 decimals in 4 iterations; Newton projection puts scattered points on an SDF contour at residual <1e-9. Strongest candidate for production (`std.field` host services).
2. **One system, three media (Spike D):** a single Kuramoto lattice state drives SDF geometry, gradient-avoiding agent motion and an exact-rational musical score (`1/5, 9/20, 1/1, …`), bit-identically replayable. Regimes are honest: intermediate coupling forms vortices (R=0.012), not synchrony; only K=10 synchronises (R=0.999). Event count is regime-insensitive — synchrony changes patterning, not density.
3. **Exactness where it is provable (Spike A):** DEC incidence operators give `d1∘d0 = 0` exactly, discrete Stokes, Euler = 1, mass-exact heat flow with an enforced proven bound `dt ≤ 1/4`.
4. **A clean negative (Spike B):** Haar wavelets compress SDF field images well (0.097 @ 5%) and denoise transients (0.231 vs MA 0.324) but are *worse than the noisy signal* on smooth tones (0.392 vs MA 0.140) — wavelets are an edges/transients primitive, not a universal sound basis.

## Limitations
Single-machine indicative measurements; "playable" = deterministic replayed input script with steering, not human play; DEC grid-only; wavelet Haar-only; inverse design shown on one convex family (non-convex will need damping). Reaction–diffusion and beyond-rotor GA were considered and deliberately deferred with reasons (FINDINGS), not silently dropped.

## Handoff
Lucy reviews; Antigravity owns any implementation. Nothing here requires kernel changes — all four spikes are optional libraries over Rounds 2–3. No other worktrees touched, no paid API calls, no large downloads.
