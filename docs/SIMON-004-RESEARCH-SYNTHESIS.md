# SIMON-004 — Round 1 research synthesis and continuity checkpoint

**Date:** 2026-12-17  
**Reviewer:** Lucy · **Director:** Matthew Watkins  
**Disposition:** research accepted as evidence for bounded integration experiments; implementation not authorised by this review alone.  
**Implementation baseline:** [SIMON-003](https://github.com/matthewjameswatkins1978-cyber/simon/blob/8e17c51fe07ce7e2bd64d1785ea44238e366b12a/docs/SIMON-003-RECEIPT.md) at `8e17c51fe07ce7e2bd64d1785ea44238e366b12a`.

## Repository evidence and provenance

The four research branches were inspected at the exact GitHub commits below. Desktop Commander also independently enumerated the Windows Git worktrees and remote heads: each research worktree was clean, tracking its origin branch at the identical SHA. All five core research documents per lane (findings, recommendations, experiments, journal, sources), prototype inventories, READMEs and graphics evidence are published. The main branch was not changed. Research is deliberately separate from implementation.

| Lane | Pinned research tree | Location |
|---|---|---|
| logic | [`8b004f729cfde861f48eb45fae9def34bc5a9603`](https://github.com/matthewjameswatkins1978-cyber/simon/tree/8b004f729cfde861f48eb45fae9def34bc5a9603/research/logic) | `research/logic/` |
| mathematics | [`ca46701d884c9492843e653966a68982724d0560`](https://github.com/matthewjameswatkins1978-cyber/simon/tree/ca46701d884c9492843e653966a68982724d0560/research/mathematics) | `research/mathematics/` |
| graphics | [`8c0d1dc6559bf50f2e66c62c00ef5b17307fa6c1`](https://github.com/matthewjameswatkins1978-cyber/simon/tree/8c0d1dc6559bf50f2e66c62c00ef5b17307fa6c1/research/graphics) | `research/graphics/` |
| music | [`56f84ba5fe0f35bc01d3615905bff21150efec28`](https://github.com/matthewjameswatkins1978-cyber/simon/tree/56f84ba5fe0f35bc01d3615905bff21150efec28/research/music) | `research/music/` |

Each tree includes `FINDINGS.md`, `RECOMMENDATIONS.md`, `EXPERIMENTS.md`, `JOURNAL.md`, `SOURCES.md`, `README.md`, and `prototypes/`; graphics additionally includes four demonstration screenshots in `evidence/`. The original reports and code remain authoritative for what each lane measured. Keep these refs reachable and retain all four lanes, including negative results. For later consolidation, import the complete research directories from these pinned commits into a documentation-only integration commit/PR, without changing the evidence, then review before merging. Do not treat research prose as permission to change the language.

## Director's vision, preserved

Simon is a human-writable, genuinely AI-first, small, embeddable, MIT-licensed multimedia language: something in the spirit of an ultra-modern Lisp, but with deliberate constraints, readable source and unusually capable creative libraries. Toolglass is the first practical home, not the limit of its use. Small kernel, batteries included *around* it. AI-first means inspectable typed semantics, local repairs, deterministic testable outputs, affordable planning, and host-owned effects; it does not mean cryptic source or AI calls embedded in the evaluator. Future Toolglass articles can teach this language, show actual programs, and honestly report experiments.

## What the lanes found

### Logic and language
- Readable source may lower to one canonical typed representation. Preserve bidirectional checking, expected types and typed holes, structured diagnostics, revision-guarded edits, pure planning and capability validation. The toy type-generation experiment found 352 numeric terms among 4,096 untyped size-four candidates; type-directed enumeration generated those 352 valid numeric terms directly. Nine hole fixtures benefited from expected types in the toy checker. These are enumeration experiments, **not** live-model performance.
- Alpha-normal identity/hash-consing and structural sharing are promising *optional tooling* for local edits. A hash is not proof of semantic equivalence; source revision and alpha-structural identity must remain distinct. SIMON-002 already hardened DAG sharing amplification: never reintroduce it via interning or compression.
- List, array-lifted and stack prototypes agreed on six workloads; rank lifting can reduce boilerplate, but fusion, memory use, real Simon fuel and model generation need measurement. Keep named combinators and explicit shapes first.
- Action values beat general effect handlers for the current trust model: in the music reification fixture, the value semantics planned 16 actions versus 8 collected in the effect-handler variant. Retain immutable first-order plans, independent host validator, grant checks and ordered execution.
- Restricted structural/lexicographic recursion prototype is not a totality proof (base-case coverage, predecessor of zero, mutual recursion and fuel remain issues). No recursion in this increment. No general macros, dependent types, CPS continuations, or stack-only surface.

### Mathematics
- Common substrate: bounded sequences, scalar fields, composable transformations and explicit seeds. This is mostly a library design, rather than a larger language.
- Forward-mode dual numbers (14 implementation LOC) reproduced known derivatives; a local derivative microbenchmark reported ~3.1M evaluations/s. This is a candidate for optional sensitivity/optimisation examples, not evidence that arbitrary named Simon functions can be automatically differentiated with no checker/evaluator work.
- W4 uses symplectic Euler already. Name the method to protect its behaviour. In one 100k-step harmonic oscillator experiment, explicit Euler accumulated disastrous error, symplectic Euler remained bounded and Verlet gave tighter bounded error; RK4 gave the smallest measured short-horizon error. Do not claim Verlet universally outperforms RK4. Use integrators appropriate to the equations and measure stability on target workloads.
- Rational arithmetic wins on exact coincidence, not absolute float error. The BigInt prototype is not executable as-is in Simon's finite-double `num` type. Prototype bounded rational/tick representation before any new scalar type.
- Euclidean patterns, SDFs, seed-controlled discrete noise and finite transform algebra have direct cross-lane support. 2D rotors are an optional comparison to conventional affine matrices; no full geometric algebra, topology, general numerical solvers, reverse-AD tapes or ambient random state.

### Graphics
- Path as data: pure turtle fold over commands outputs segments, then the host renders. Affine 2×3 matrices compose and interoperate with SVG/CSS; use as the first transform representation. Bézier evaluation and capped de Casteljau subdivision enable curves. Finite symmetry transforms and bounded parallel rewriting/L-systems multiply expressiveness without unbounded recursion.
- SDF primitives and smooth CSG offer a great visual payoff. Reference JS rendered 235,200 point samples in 53 ms in the lane's reported environment. Host rasterisation budgets matter; runtime Simon performance has not been established.
- OKLab/OKLCH interpolation and named gamut policy are useful; tested round trips, with actual display differences also depending on gamut mapping/quantisation. Explicit seeded hash/value noise supports repeatable art; version algorithm and specify integer arithmetic. Do not use ambient random state.
- The proposed recursive tagged field trees are a hypothesis, not an implemented Simon datatype. Use a finite checked, bounded, compact recipe (e.g. flat list/node table with references only to earlier nodes) or a specialised host operation. Never expose arbitrary AST execution or raw markup. Validate field/path/track sizes, depth, coordinate ranges, and raster quotas before work. Animation tracks are an untested but attractive exact-time application.

### Music
- Separate abstract pitch, timing, performance and rendering: represent integer step with explicit tuning context; MIDI/12-EDO is a codec, not the definition of pitch. 19/31 EDO and explicit just-ratio maps were demonstrated; do not assume transformations preserve perceived intervals in every tuning. Temperament mapping and sound generation are host responsibilities.
- Exact rational musical time and finite window queries support polymeter, polyphony, canon and deterministic alignment. Integer ticks are fine *when exactly representable*; arbitrary rational rhythm needs bounded rational data. Define normalisation, overflow rejection, window boundaries and policies for negative pickup times.
- Transposition/inversion, retrograde, rotation, Euclidean rhythms and canon are useful compositional verbs. The prototype tested exact 3:4 alignment, TnI group laws, pitch classes, PLR, Euclidean gaps, voice leading, patterns, temperament and cross-media reflection. PLR and standard pitch-class set theory are scoped specifically to 12-EDO; additional tunings use their own defined semantics.
- Exact voice-leading permutations scale factorially; six-voice prototype ~0.395 ms, not a full Simon fuel measurement. Defer this optional analysis facility until caps and a musical use case are settled. No general synthesis engine, score editor, unbounded streams or Fretpress dependency in the kernel.

## Synthesis — the shared abstraction is the contribution

The four lanes independently converged on **structured values + bounded transformations + exact coordinates where equality matters + separately governed rendering**. Time, pitch, path, colour and state are not interchangeable numbers; their shared algebra is useful without claiming the domains are identical. A mathematical pattern can produce an image, a rhythmic phrase and an animation from one finite source. They can be synchronised, transformed and verified from the same interpreted plan.

### Recommended staging for SIMON-004 (proposal, not an implementation claim)

| Priority | Proposed capability | Boundary and reason |
|---|---|---|
| 1 | Shared finite pattern/sequence vocabulary: rotate, reverse, interleave, tile, Euclidean distribution | Named pure functions on existing lists and records; charge output and operations, cap expansion; one contract used across multiple media. |
| 1 | Exact time experiment: safe integer tick grid + normalised bounded rational values where needed | Compare representations with exact common-boundary tests; no new numeric type by default. For number-backed pairs, validate safe integers, sign/gcd/denominator and reject overflowing intermediate operations; use bounded host BigInt only behind explicit schema if necessary. |
| 1 | Transform vocabulary, graphical paths, turtle fold, musical steps and pitch transformations | Same compositional idea, domain-specific contracts. Graphics 2×3 matrices; music affine step/TnI with explicit temperament/context, time offsets, shared definitions of composition. Pure data, validated render actions. |
| 1 | Strengthen inspect/describe/repair and empirical AI-first testing | Reuse SIMON-003 structural IR experiment and existing revision-bound edits; preserve source roundtrip and authority boundary. Do not bless syntax solely by token counts. |
| 2 | Seeded noise, SDF primitives/capped field recipes, bounded curves, L-system grammar, OKLCH palette interpolation, symmetry groups | Optional creative package(s), host does display/raster/clock; check input, payload, expansion and work budgets. |
| 2 | Windowed music events, keyframe/animation tracks, named oscillator integrators | Exact clocks where relevant, finite windows, bounded host scheduling and deterministic replay. Design pitch, time, transform APIs before increasing schema surface. |
| 3 | Dual sensitivity, rank lifting, optional advanced music theory (PLR/sets/voice leading), 2D rotors | Targeted experiments with a workload and comparison to existing combinators. No mandatory new types or semantics. |
| Defer | General recursion, closure/macro expansion, effect continuations, full algebra engines, arbitrary recursive record trees, reverse AD, solver, 3D/DSP core | Not justified by current workloads; require separate scope decision and boundedness/security evidence. |

Keep zero runtime dependencies in kernel, MIT provenance, and optional modular packages; avoid borrowing GPL/AGPL implementations from TidalCycles/Strudel. Reimplement documented mathematical ideas independently, cite sources and record provenance. A source review is not a licence audit of all external material.

## Experiment and acceptance gates

1. **Before any feature:** re-run main build/test/bench; preserve SIMON-003 baseline reported 49 passing tests, runtime-host 17,142 B gzip, core-host 19,762 B gzip, batteries included 21,028 B. Measure same bundler/method; minimal entry points remain separate. Report actual numbers and any agreed budget exception.
2. **One primary cross-media exhibit:** single bounded pattern of pulses transformed into (a) a turtle/affine motif, (b) pitched rhythm under an explicit tuning, and (c) finite animation keyframes. Show source and resulting artifacts, exact alignment oracle, stable output under a fixed seed, no external authority before run. This is a proposed workload, not existing functionality.
3. **Independent fixtures:** pattern cardinality/gaps/rotation, 1/3+1/3+1/3, 3:4 coincidence and 3/4 realignment, denominator and intermediate overflow, window boundary, negative/pickup policy, matrix composition and inverse/singular policy, pitch transform group law with context, path/curve caps, invalid manifests/action args, stale generation, replay, expansion and DAG amplification attacks. Numerical tolerance appropriate to graphics; exact time equality appropriate to music. Cap every producing operation and measure fuel/allocation/host work.
4. **LLM evaluation:** SIMON-003 local/frontier adapter is ready but live trials remain pending permission/access. Compare readable A/B, S-expression C and Lisp spike; structured IR primarily for edits. Compare JS baselines with same fixtures/oracle and manifest; distinguish correct first-pass, compile-only, repair effectiveness, tokens/latency/fuel; record model versions, trials, confidence intervals and costs. No paid invocation without approval. Current W1–W5 token-only results (o200k_base) are A 1,249, B 1,155, C 1,173, Lisp spike 1,005, IR JSON 1,928, untyped JS 832, validated JS 1,210. Token count alone is not evidence of AI programmability.
5. **Release gate:** review implementation separately; include executable examples, negative tests, package sizes, provenance, data/schema documentation and an exact receipt SHA, then publish. Avoid choosing a primary syntax or promising a fully rounded product until real uses validate choices.

## Evidence limits and continuity

This is a comparative review of the four pinned reports, their experiment descriptions, and file/commit inventory; the reported lane tests and timings were not independently rerun or each cited paper independently checked in this review. The prototypes are deliberately constrained JavaScript experiments, not proof of equivalent Simon functionality or performance. All four original lanes remain published; no research was silently merged to main. Archive the full original artifacts in GitHub; Lantern Keeper should contain a scoped revision-bound continuity note referencing this synthesis and the four exact research trees (not stand in for GitHub). Any persistence blockage must be honestly reported; a GitHub document is not evidence that LK received it.
