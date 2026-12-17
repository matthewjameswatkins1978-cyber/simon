# SIMON-LOGIC-001 — Recommendations: Simon's Computational Foundations

Ranked shortlist, reproducible evidence, rejected alternatives, and questions for the other
research disciplines. These are research recommendations for Lucy's synthesis and Matthew's
decision; no core changes were made in this lane.

## Ranked shortlist

| Rank | Mechanism | Confidence | Main evidence | Approx. cost at Simon's scale |
|---:|---|---|---|---|
| 1 | **Canonical typed core IR with alpha-insensitive, hash-consed node identity and local patching** | High | P1 (8/8 equivalence fixtures; 3 nodes changed independent of width) | Small: extend existing AST/hash/patch with de Bruijn canonicalisation, canonical field order and node interning |
| 2 | **Bidirectional checking with expected-type propagation into typed holes + machine-actionable diagnostics** | High | P2 (well-typed fraction 1.5% at size 7; 352/352 typed candidates; 9/9 holes typed vs 0/9 synthesis-only); Mündler 2025; Hazelnut/Hazel | Small–moderate: explicit check/synth modes, hole expected-type metadata, stable error codes/fix fields; already partly present |
| 3 | **Capability operations as immutable action values with host-owned fail-closed validation; handlers only as host-side interpretation (collect = plan), no general multi-shot continuations in core** | High | P3 (0 actions executed on invalid/denied plan vs 1 for direct handler; collect equals plan on W1/W3; CPS adds code and maintains validation risk) | Small: mostly consolidates/pins down SIMON-001's existing action-value architecture |
| 4 | **Structural editing/repair protocol: revision-bound node patches + typed holes + stable diagnostic/fix payloads + one canonical formatter** | High | P1 patch locality; Hazelnut/Hazel theory; toke/Lingo machine-first diagnostics evidence | Small–moderate: expose typed hole context and machine-applicable fixes on existing patch/check APIs |
| 5 | **Admit checked self-recursion via structural/lexicographic measures while keeping fuel as a separate hard cost bound** | Medium–High | P6 (accepted plus/mult/fib/ack with ~50 LOC checker; rejected 3 bad patterns + mutual; fib(18) exceeds 50k fuel despite termination) | Small checker + annotation syntax; must pair with totality/base-case design |
| 6 | **Rank-polymorphic homogeneous arrays as a shared bulk-operation layer for mathematics, graphics and music** | Medium–High | P5 (6/6 equal results; source bytes 5–27 vs 37–63 on several workloads; AST nodes 4–11 vs 14–21; runtime shape checks) | Moderate: values/type + elementwise lifting + reductions + shape checks; defer dependent rank types |
| 7 | **Semantic compression as canonical form + structural sharing + abstraction, measured under one tokenizer** | Medium | P4 (DAG tree 53,222 B → 592 B at 200 copies; metric proxies disagree; toke canonical within-language 24.6% vs cross-tokenizer caveat) | Low incremental cost if built on ranks 1–2; avoid glyph golf/custom tokenizer |
| 8 | **Defer user macros; if macros are ever added, adopt a hygienic scope-set model with bounded/staged expansion** | Medium (deferral) | Flatt 2016; Rhombus 2023; no prototype (binding/scope cost not tested) | Not needed in kernel now; expensive to add later without a plan |

---

## Detailed recommendations

### R1 — Make the canonical core the single semantic spine (rank 1)

- Use one small core IR for all surfaces (brace syntax, indentation syntax, any future
  readable form). Surface parsing must be total/deterministic and lower to that IR; checking
  and evaluation should see only the IR.
- Canonicalise bound variables (de Bruijn indices or an equivalent alpha-invariant scheme),
  normalise `-0`, reject non-finite numbers, and sort record fields if records are
  semantically unordered. Keep hole names explicit and identity-bearing.
- Hash-cons nodes so identical canonical subtrees share a content address; expose a
  **canonical revision/hash** for AI edits and caching. Clearly label it alpha-structural,
  *not* semantic equivalence (P1 shows why: it does not equate algebraic identities).
- Keep one canonical formatter; two surface syntaxes may exist as *inputs*, but a single
  canonical output form keeps diffs, token contexts and model adaptation stable.
- Structural patch paths should address canonical nodes and carry a revision guard (already
  SIMON-001's `patchNode` direction). P1 measured path length 2 → 3 changed nodes at widths
  8/64/256, independent of fan-out.

**Cost/risk:** small; main cost is choosing and documenting the canonical binder/field
rules. Do not introduce user macros into this IR without a separate hygiene design.

### R2 — Elevate bidirectional typing to the AI generation/repair interface (rank 2)

- Keep explicit function signatures and inferred local bindings (Simon already does this);
  make the checker's two modes explicit: **synthesise** types bottom-up where possible and
  **check** terms against expected types top-down, especially through operator signatures,
  `if` branches, list/record construction, function arguments and holes.
- Attach an expected type (and scope) to every typed hole. P2 showed bidirectional checking
  typed 9/9 hole positions; synthesis-only typed 0/9. This is exactly what enables
  type-directed completion and constrained generation.
- Emit machine-readable diagnostics with stable error codes, spans, and a `fix` field
  (toke/Lingo show this is what repair loops consume; Hazel shows incomplete programs
  should still have typed structure). Keep the existing `describe()`/GBNF exporter derived
  from the same manifest/type metadata.
- Expose a **type-directed generation/decoding hook** rather than requiring untyped
  enumeration: P2 measured the well-typed fraction falling from 100% at size 1 to 5.6% at
  size 5 and 1.5% at size 7; type-directed generation produced only valid terms by
  construction (352/352 at size 4 vs 4,096 untyped candidates matching 352).
- Do **not** add full Hindley–Milner inference, dependent types, refinement/SMT types, or
  typeclasses in Round 2. The small first-order bidirectional core gives most of the AI
  benefit without the type-system complexity; learn from Simon's existing checker instead
  of replacing it.

### R3 — Keep capability operations as immutable action values; use handler patterns only at the host boundary (rank 3)

- Default semantics: `cap.op(args)` constructs a frozen action value; pure evaluation
  produces a complete plan. The host re-validates every action's capability/op/arity/type/
  bounds against the current manifest/grants before executing action 0.
- Document the theoretical bridge clearly: a **collect handler** over capability operations
  is exactly the planning step (P3: W1/W3 collected actions matched pure plans). Hosts may
  implement test/dry-run handlers that collect or simulate, and deny handlers that refuse,
  without changing the core semantics.
- Do **not** put general multi-shot algebraic-effect handlers/continuations in the core.
  P3 showed multi-shot choice is expressible with CPS (4 outcomes) but adds evaluator/
  handler machinery and complicates pre-validation/boundedness. The pure core can express
  the same finite search with explicit `map`/`flatten` lists.
- Preserve essential authority properties: unforgeable action tag (prototype used a private
  Symbol; Simon already has `__simon` + null-prototype records), no ambient authority,
  no action nesting in state/event types, and honest partial-execution reporting.
- Be explicit about the remaining guarantee boundary: pre-validation catches schema/policy
  errors (P3: 0 effects executed for invalid/denied plans vs 1 for direct handler), but
  cannot prevent an executor throwing at runtime (valid plan failed at index 1 after 1
  executed). Do not claim transactional rollback.

### R4 — Treat structural editing and repair as a first-class protocol (rank 4)

- Provide a small node-addressed edit API (path + replacement/revision) that is
  deterministic, local and hash-verified (P1 patchWide). Combined with typed holes (R2)
  this lets an AI edit incomplete/incorrect programs without reconstructing entire files.
- Keep the structure-editor contract modest: the core does not need an interactive editor
  calculus, but its patch/check APIs should preserve the Hazelnut/Hazel invariant that
  every reachable edited state is syntactically well-formed and either well-typed or
  wrapped in a clearly typed hole.
- Machine-first diagnostics: stable code, span, expected/actual type, hole identity, and
  machine-applicable fix where safe. Human CLI output remains a thin renderer over that
  data. This is supported by Hazelnut/Hazel theory and by toke/Lingo's reported design
  practice (vendor claims; not independently benchmarked here).

### R5 — Allow checked structural recursion, but keep fuel mandatory (rank 5)

- SIMON-001 currently bans all recursion for boundedness. Recommend allowing **self-
  recursive named functions** whose recursive calls are statically proven to decrease a
  well-founded measure: structural subterms for inductive data, or an explicit
  lexicographic measure on parameters. P6 accepted `plus`, `mult`, `fib` and Ackermann with
  a ~50-line checker; rejected direct loops, growing arguments, swaps and mutual recursion.
- Keep mutual recursion forbidden at first (P6 rejects it conservatively; size-change or
  call-graph measures can be revisited later). Keep fuel/allocation/depth caps mandatory:
  `fib` passed the termination checker yet exhausted a 50,000-step budget at `fib(18)`
  (71,065 steps) and took 186,070 steps at `fib(20)`. Termination and cost are independent.
- Address the totality gap before claiming totality: P6's checker uses a partial
  `sub1` (predecessor of zero errors) and does not check base-case coverage. Either (a)
  require pattern matching/exhaustiveness over inductive data, or (b) initially document
  accepted functions as *terminating under partial-operation errors* and enforce runtime
  errors through the evaluator's existing failure semantics. Do not advertise total
  correctness without base-case/totality checking.
- Fuel metering overhead in the small P6 JS prototype was ~1.04–1.08× (indicative); cost is
  low relative to the expressive gain for nested data, tree/geometry recursion and music
  patterns. Measure in the real Simon evaluator before shipping.

### R6 — Add a small rank-polymorphic array layer as a shared bulk abstraction (rank 6)

- Shared candidate for mathematics, graphics and music: homogeneous numeric (and later
  general) arrays with:
  - automatic elementwise lifting of scalar unary/binary operations with scalar extension,
  - whole-array reductions (`sum`, `mean`, `std`/equivalent) and shape/rank inspection,
  - range/iota and reshape/transpose-style primitives as needed by workloads,
  - **runtime shape checks** with clear errors; optional static rank/shape checking later.
- Experimental support (P5): six workloads matched list/combinator results exactly; array
  source bytes dropped from 44→18 (norm), 43→5 (scale matrix), 63→5 (matrix add),
  45→27 (turtle coords), 37→19 (music pattern), 60→22 (normalize matrix); AST nodes also
  fell. Evaluator steps fell because explicit `map`/closure overhead disappeared (scalar
  arithmetic counts stayed equal). This is a program-shape/interpreter result, not a native
  performance claim; Futhark's work suggests real speedups require fusion/compilation.
- Prefer runtime shape checks now; Remora-style static rank/shape typing (restricted
  dependent indices) is principled but heavier than Round 1 warrants. Revisit if shape
  errors dominate or if batch/GPU hosts need compile-time guarantees.
- Do **not** adopt a concatenative stack language as the primary surface. P5 concatenative
  programs were compact and binder-free (6–9 tokens for four workloads, no alpha-renaming),
  but general code needs stack shuffling and arity reasoning, and model/human readability
  was not measured. Keep point-free/tacit or quotation ideas as an optional surface/DSL
  experiment (potential music-pattern notation), not the foundation.

### R7 — Pursue semantic compression through representation and abstraction, not tokenizer golf (rank 7)

- Build on R1 (one canonical form + hash-consed DAG) and R2 (types/holes shrink search).
  P4 showed structural sharing cuts repeated-structure serialisation dramatically
  (200 copies: 53,222 B tree → 592 B DAG; 2,001 occurrences → 7 unique nodes), while small
  realistic programs share only ~6–13%, so do not expect dramatic savings on ordinary
  source.
- Guidance for future measurements: always compare under one tokenizer on both sides;
  report bytes and tokenizer counts separately; do not repeat toke's withdrawn
  cross-tokenizer comparison (its corrected numbers show 1.30–1.34× Python tokens while
  canonical form still saved 24.6% within toke). One canonical form per construct is worth
  keeping for consistency and model adaptation, but custom glyph alphabets/tokenizers are
  not justified by current evidence.
- Consider library/abstraction extraction only if repeated patterns become a measured
  nuisance; LILO-style compression is research-grade and adds search/documentation cost.
  Our P4 abstraction example showed description length and deflate can disagree, so define
  the target metric before optimising.

### R8 — Defer user macros; plan for hygienic scope sets if ever needed (rank 8)

- Simon's small core, explicit signatures, named functions/combinators and single effect
  mechanism cover the founding workloads without user macros. Macros add expansion
  staging, hygiene, unbounded compile-time work and harder canonicalisation/patching.
- If future evidence demands syntactic extension, use the Racket/Rhombus line: binding as
  sets of scopes (Flatt 2016), non-parenthesised readable syntax with hygienic macros
  (Rhombus), and bounded/staged expansion. Do not default to a traditional unhygienic Lisp
  macro tower, and do not add macros before the canonical IR and diagnostics are stable.

---

## Rejected or deferred alternatives

1. **S-expression-only surface syntax / traditional Lisp macro tower.**
   Rejected as the *only* human surface: readable syntax lowered to the same core is at
   least as compact in our small fixtures and preserves human writability; Rhombus shows
   Lisp-level extensibility does not require parentheses. Keep S-expressions as a perfectly
   good canonical/debug surface, not a forced user syntax. Defer macros (R8).
2. **JSON-AST-only surface input.**
   Rejected: verbose, poor human readability, and ignores readable syntax/AI balance.
   JSON is useful as an interchange/serialisation format, not the authoring language.
3. **General algebraic effects with multi-shot continuations in the core.**
   Rejected for Round 1: CPS/handlers add complexity, direct effects execute before full
   plan validation (P3: 1 effect before reject), and multi-shot semantics require
   budgets/explicit enumeration. Keep collect/simulate/deny as host-side interpretation
   patterns over action values.
4. **Unrestricted recursion or static ban on all recursion.**
   Rejected both extremes: unrestricted breaks boundedness; blanket ban blocks useful
   inductive algorithms. Choose checked structural/lexicographic recursion + mandatory fuel
   (R5), with totality follow-up.
5. **Full dependent rank/shape types (Remora-style) in Round 1.**
   Deferred: static shape soundness is valuable and established, but dependent index
   languages and type-level shape arithmetic are too heavy for Simon's tiny kernel.
   Runtime shape checks now (P5); revisit with concrete shape-error evidence.
6. **Concatenative stack syntax as primary language.**
   Not adopted: compact and binder-free, but requires stack-effect reasoning and shuffles;
   no model readability evidence. Retain tacit/quotation ideas as optional surface/pattern
   notation if graphics/music want them.
7. **Full HM inference, refinement/SMT types, typeclasses, dependent types.**
   Deferred: bidirectional first-order core + typed holes captures the AI-generation benefit
   at a small fraction of the complexity. Learn from Lingo/Lean-style systems, but do not
   import their proof/SMT burden into the kernel.
8. **Glyph golf / bespoke tokenizer / cross-tokenizer token comparisons.**
   Rejected: measurement error risk is documented by toke's correction; canonical form and
   structural sharing are the defensible levers.
9. **Whole-memory / mirror-based Threadmoth editing bridges.**
   Operational finding: the edit bridge refused this checkout's targets, so
   repository-local Threadmoth CLI was used with preview/apply certificates. This is a
   workflow note, not a language finding.

---

## Questions for the other research disciplines

### To Mathematics
1. What numeric tower is minimally sufficient: IEEE-754 doubles only, or exact
   integers/rationals (and how to keep zero runtime dependencies)? Which mathematical
   workloads fail first with doubles (combinatorics, modular arithmetic, exact ratios,
   symbolic algebra)?
2. Should equality stay structural/binary, or do mathematicians need algebraic
   normalisation/rewrite laws (e.g., ring/group identities) enough to justify e-graph-style
   canonicalisation? Which laws are non-negotiable?
3. For arrays, is runtime shape checking acceptable for mathematical code, or do you need
   static rank/shape guarantees (Remora-style) for matrix/tensor reasoning? What rank/axis
   operations are essential beyond elementwise lifting and whole-array reductions?
4. For checked recursion, is an explicit lexicographic measure over named parameters usable
   for proofs/definitions, or do you prefer structural recursion over inductive data with
   pattern matching? What inductive data (nat, list, tree, rational, polynomial) matters
   first?
5. Do you need exact symbolic expressions / lazily infinite structures, or can Round 1
   remain finite, bounded and numeric?

### To Graphics
1. Are homogeneous rank-2/3 arrays (`M * 2`, affine transforms, per-vertex coordinates)
   plus scalar/vector/record primitives sufficient for the graphics workloads you care
   about, or do you need dedicated geometry types (points/vectors/colours/transforms/
   intervals) in the core or prelude?
2. What graphics operations must be deterministic and bounded in a pure plan: turtle/path
   geometry, transforms, sampling, fractals (which need checked recursion or combinators)?
   What shape/rank errors have you hit that would justify static rank checking?
3. Is a rank-polymorphic array layer with runtime shape checks and plan-before-execute
   compatible with canvas/GPU/vector host backends, or do graphics hosts need different
   evaluation/staging (e.g., shader kernels, GPU buffers)?
4. What shared abstractions with Music/Mathematics (e.g., sequences of points, affine
   maps, time-parameterised curves, arrays of coordinates) should Simon core expose rather
   than each host reimplementing?
5. Please provide 2–3 concrete graphics workloads (with expected outputs) that exercise
   recursion, arrays, records/actions and bounded fuel, for Round 2 acceptance tests.

### To Music
1. Is Simon's current discrete action list (W2: pitch/time/velocity notes) sufficient for
   Round 1 music, or do you need first-class patterns over rational/continuous time
   (Tidal-style time-varying functions), and if so what is the minimal bounded version?
2. Should music reuse the rank-polymorphic array layer for pitch/time/velocity grids and
   control curves, or do you prefer streams/sequences/patterns with their own composition
   operators? What shared abstractions with Graphics/Mathematics are essential?
3. How should boundedness and determinism interact with scheduling/latency: fixed step
   counts, host-clocked streaming, or offline plan generation only? What must be validated
   before the first sound/action?
4. Do you need quotations/point-free notation for pattern transforms (our concatenative
   `[ 12 mod 60 + ] map` was compact), or is readable named-function syntax preferable for
   AI/human authorship?
5. Please provide 2–3 concrete music workloads (with expected outputs/checks) that
   exercise patterns, stateful transport, and shared array abstractions for Round 2.

### To the programme (Lucy / cross-discipline)
1. Which mechanisms belong in the **core kernel** versus a **prelude/host library**:
   rank-polymorphic arrays (R6), checked recursion (R5), and any pattern/stream layer?
2. What is the measurable acceptance bar for semantic compression (one tokenizer,
   execution correctness, repair iterations) before optimising syntax further?
3. Should Round 2 implement R1/R2 refinements first (canonical IR + hole expected types +
   diagnostics), then evaluate recursion/arrays against concrete disciplinary workloads
   rather than adding both at once?
