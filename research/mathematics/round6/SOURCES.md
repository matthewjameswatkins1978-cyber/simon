# SOURCES — SIMON-MATH-006

- Simon 0.1 roadmap, `docs/SIMON-0.1-ROADMAP.md` @ `ace6696646a4d78a4f3d37df81d49a4af6ace2ef`
  (fetched from origin) — the qualification framing: "fields and damped inverse
  fitting when qualified"; contract guarantees distinguishing type validity, fixture
  checks, verified invariants and unknown; static costs only when defensible;
  exact vs tolerance-based results distinguished. Production receipt `641045c`
  noted as not yet independently accepted; no SUT claims made here.
- Levenberg (1944) / Marquardt (1963); Nocedal & Wright, *Numerical Optimization*
  (2006) — LM damping and conditioning (cited Round 5, the algorithm qualified here).
- Kasa, "A circle fitting procedure and its error analysis", IEEE Trans. Instrum.
  Meas. 25 (1976) — the independent algebraic circle-fit oracle.
- Prior rounds in this repo: Round 3 field format (dim ≤ 4 cap — the constraint
  behind Finding 1), Round 5 `fit2.mjs` (family builders reused for fixtures;
  LM behaviour and degeneracy evidence), Round 4 projection (target generation
  approach, here re-implemented against the oracle for independence).
All code original, MIT-compatible per lane instructions.
