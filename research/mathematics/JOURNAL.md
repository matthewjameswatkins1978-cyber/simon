# JOURNAL — SIMON-MATH-001 (Round 1)

Research director: Lucy. Authority: Matthew. Licence for this lane's output: MIT (per packet).
Scope honoured: all work inside `research/mathematics/` on `research/mathematics`; Simon core untouched.

## Method
1. Read Simon's actual semantics first (`docs/SEMANTICS.md`, `src/core/types.ts`, W4 example) so recommendations fit the real language: one numeric type (`num`, finite IEEE-754 double), frozen lists/records, no recursion, no closures-as-values beyond named functions in combinators, fuel-metered bounded evaluation, host-owned effects.
2. Surveyed candidate mechanisms across the packet's twelve areas via primary/secondary sources (SOURCES.md).
3. Built zero-dependency prototypes for the five mechanisms that survived a "does it make a hard creative computation substantially easier, at tiny implementation cost?" filter; measured them (EXPERIMENTS.md).
4. Ranked, rejected the rest with reasons, and proposed a compact foundation (RECOMMENDATIONS.md).

## Key observation that shaped everything
Simon already has the seeds of the answer:
- W4's `sim_step` updates velocity *before* position using the new velocity — that is **symplectic Euler**, not naive Euler, apparently by accident. Naming and generalising it costs almost nothing and prevents a real failure mode (explicit Euler energy grew by ~10^108 over 100k steps in our test).
- `map`/`fold`/`repeat` over lists is already a *signal/sequence* calculus. Music patterns, animation curves, geometry samples and simulation traces are all `list<num>` (or lists of records) — one pattern algebra serves all four founding disciplines.

## Epistemic labels used throughout
- **Established**: peer-reviewed / textbook result, or directly reproduced here.
- **Experimental evidence**: measured in `prototypes/` in this lane (Node v24.19.0, this machine).
- **Hypothesis**: plausible, fits Simon's constraints, not yet tested inside Simon's evaluator.
- **Speculation**: noted for other lanes; no recommendation rests on it.
