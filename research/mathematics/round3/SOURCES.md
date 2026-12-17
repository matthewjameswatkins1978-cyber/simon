# SOURCES — SIMON-MATH-003

No new downloads this round; sources are prior-round consulted works plus the in-repo
commission. Prototype code is original, MIT-compatible per packet; no code copied.

- Integration register (in-repo, `F:/Projects/simon` @ 00b07a5):
  `docs/SIMON-005-RESEARCH-INTEGRATION-REGISTER.md`, Commission 3 — the question,
  the `{kind:…}` sketch evaluated against primitives in FINDINGS, and the note that
  `gfx.sd_circle/sd_box/smin` already exist as scalar stdlib (SIMON-005).
- Quilez, distance-function corpus (iquilezles.org) — SDF combinator practice,
  polynomial smooth-min form; cited Round 1, reused here as `smin` semantics.
- Baydin et al., "Automatic Differentiation in Machine Learning: a Survey", JMLR 2018;
  Hoffmann 2016 — forward dual numbers (Round 1 sources); basis for the
  gradient-only-where-justified decision and the rejection of tape/reverse mode.
- Hairer, Lubich, Wanner, *Geometric Numerical Integration* — background only
  (simulation fields as consumers); no integrator claims this round.
- `Math.hypot` (ECMAScript spec, scaled hypotenuse algorithm) — the stability
  mechanism behind `len`; overflow behaviour verified empirically in tests.
