# SIMON-LOGIC-001 — Findings

Evidence tags: **[ESTABLISHED]**, **[EXPERIMENTAL: Pn]** (our reproducible prototype in
`prototypes/`), **[HYPOTHESIS]**, **[SPECULATION]**. Exact deterministic counts are from
`prototypes/prototype-results.json`; millisecond figures are indicative single-machine Node
v24.19.0 measurements.

## Executive answer

**Yes — a single compact semantic model can support readable human source and efficient AI
manipulation, provided the model separates three things that are often conflated:**

1. **Surface syntax** (human-readable, one or more concrete forms, canonical formatting),
2. **Canonical core representation** (small typed IR, alpha-insensitive node identity,
   structural sharing, stable node addresses), and
3. **Interpretation/authority** (pure evaluation of capability-valued actions, with
   host-owned validation and execution).

The smallest coherent mechanism set found in Round 1 is: a canonical typed core with
bidirectional checking and typed holes; capability operations as immutable action values;
fuel-bounded evaluation plus optionally statically checked structural recursion; and a
small rank-polymorphic array layer for shared mathematical/creative bulk operations. General
user macros, full dependent types, and general multi-shot effect handlers are not needed
for Round 1 and cost more than they return at Simon's current scale.

---

## 1. Can one compact semantic model serve readable source and machine manipulation?

### Established background
- S-expressions (McCarthy 1960) made code-as-data and a tiny evaluator possible, but Lisp
  semantics do not require Lisp parentheses: Rhombus and Racket show a readable,
  non-parenthesised surface lowering into a scope-set-based core. [ESTABLISHED]
- Alpha-equivalence is canonically represented with nameless/de Bruijn indices
  [ESTABLISHED]; content-addressed systems such as Unison hash ASTs, but hash equality is
  structural and does not by itself imply semantic equivalence. [DESIGN EVIDENCE]
- Hash-consing/e-graphs compactly represent shared/equal structure; e-graphs go further to
  congruence closure and equality saturation, which is a rewrite-engine capability rather
  than a prerequisite for a small kernel. [ESTABLISHED]

### Experimental evidence (P1 canonical)
Two surface syntaxes (S-expression and a readable expression syntax) parsed to the same
core IR in 8/8 equivalence fixtures: alpha-renamed `let`/`fn`, shadowing, record field
order, nested records/action calls, and hole-name identity. Correctly *different* terms
(e.g., `x + y` vs `y + x`, holes `?h` vs `?other`) hashed differently. [EXPERIMENTAL: P1]

- De Bruijn canonicalisation removed binder names; record fields were sorted; `-0` was
  normalised; non-finite numbers rejected.
- Hash-consing recorded `occurrences` vs `uniqueNodes`: small realistic workloads shared
  modestly (turtle-star 16 occurrences / 15 unique, 6.3%; music-pattern 31/27, 12.9%);
  a deliberately repeated subexpression was 15/9 (40%). [EXPERIMENTAL: P1]
- Structural patching on canonical trees changed only the path ancestors and replacement:
  path length 2 and **3 changed nodes** for wide lists of width 8, 64 and 256 (total nodes
  9 → 65 → 257), so patch work is independent of sibling width. [EXPERIMENTAL: P1]
- Readable surface fixtures were slightly shorter in bytes than S-expression equivalents on
  the same tiny expressions (e.g., record fixture 18 vs 23 bytes; action/record fixture
  39 vs 43 bytes), but this is a tiny sample and not an LLM token measurement. [EXPERIMENTAL: P1]

### Interpretation / limits
- Human-readable source and canonical machine representation are compatible if the
  readable form lowers deterministically to one core IR. This is exactly the architecture
  SIMON-001 already sketches with its shared `Program` AST and Candidate A/B.
- **Canonical hash ≠ semantic equality.** Our hash is alpha-structural, not law-aware; two
  semantically equal but syntactically different programs still differ. If Simon later
  wants semantic hashing/rewrite, e-graphs or normalisation-by-evaluation are the mature
  next tools, not something to hand-roll into the kernel now. [HYPOTHESIS]
- Canonical JSON is verbose (our DAG comparison shows the benefit of sharing, but tree JSON
  is not a compact wire format). A canonical binary/compact node encoding would be needed
  if wire size matters; not prototyped. [HYPOTHESIS]

---

## 2. Bidirectional typing and type-constrained generation

### Established background
- Bidirectional typing separates **checking** (known expected type) from **synthesis**
  (type inferred from term); checking supports richer features and improves error locality
  (Dunfield & Krishnaswami 2021). [ESTABLISHED]
- Hazelnut/Hazel structure editing puts terms with inconsistent expected types inside typed
  holes and preserves services on incomplete programs. [ESTABLISHED]
- Type-constrained decoding (Mündler et al., PLDI 2025) reports compilation errors more than
  halved and functional-correctness gains for LLM synthesis/translation/repair. [THIRD-PARTY MEASUREMENT]

### Experimental evidence (P2 typegen)
Tiny first-order typed language: `num`, `bool`, `list<num>`, and context `x,y:num`,
`xs:list<num>`, `f:num->num`, with monomorphic operators and a polymorphic `if`. Untyped
grammar enumeration includes all syntactically well-formed terms; typed counts are from a
type-directed generator. Materialised enumeration at sizes 1–4 matched the typed DP counts
exactly (`allVerificationPassed = true`).

| Term size | Untyped terms | Well-typed total | Well-typed Num | Fraction well-typed |
|---:|---:|---:|---:|---:|
| 1 | 8 | 8 | 4 | 100% |
| 2 | 32 | 12 | 12 | 37.5% |
| 3 | 384 | 80 | 56 | 20.8% |
| 4 | 4,096 | 488 | 352 | 11.9% |
| 5 | 51,200 | 2,880 | 2,144 | 5.6% |
| 6 | 663,552 | 19,744 | 14,336 | 3.0% |
| 7 | 8,978,432 | 136,128 | 99,776 | 1.5% |

- At size 4, the type-directed generator produced **352/352 valid** `num` terms; untyped
  enumeration produced 4,096 candidates of which only 352 matched the target type. In the
  prototype's unoptimised JS, typed generation took ~0.08 ms vs ~73.5 ms for untyped
  enumerate-and-check (indicative; the ratio is dominated by throwing type checks on
  ill-typed terms, so treat it as an order-of-magnitude signal, not a general speedup claim).
  [EXPERIMENTAL: P2]
- Bidirectional checking recovered an expected type for **9/9** hole positions across
  sample terms (`cons(?h, xs)`, `if ?c then ...`, nested arithmetic/conditionals); a
  bottom-up synthesis-only checker recovered **0/9** because an unconstrained hole has no
  synthesised type. [EXPERIMENTAL: P2]

### Interpretation
- The value of bidirectional typing for Simon is **not primarily annotation saving**; it is
  that check mode gives holes and subterms an expected type that can drive generation,
  repair and constrained decoding. This aligns with Simon's existing holes and GBNF
  exporter, and suggests making expected-type propagation explicit in the checker/diagnostic
  API. [HYPOTHESIS, supported by P2 and external PLDI 2025 evidence]
- Full HM inference is unnecessary; explicit top-level signatures plus local inference and
  check-mode propagation is a good small-language fit. Full dependent types or
  refinement/SMT checking (as in Lingo/Lean-style systems) are out of Round 1 scope by cost.

---

## 3. Algebraic effects vs capabilities/action values

### Established background
- Algebraic effects + handlers model operations with handlers that reinterpret them
  (Plotkin & Pretnar; Pretnar tutorial); Koka shows practical row-typed effects and
  handlers with efficient reference counting. [ESTABLISHED]
- Object-capability security holds authority in unforgeable references; Simon's
  host-owned manifests/grants/execution follow this philosophy. [ESTABLISHED]
- Interaction trees/free monads give a semantic view of effectful programs as request trees
  interpreted by a host. [ESTABLISHED]

### Experimental evidence (P3 effects)
One capability-operation core was interpreted in two ways: pure action-value planning and
CPS algebraic-effect handlers.

| Workload | AST nodes | Pure steps | Actions planned | CPS steps | Collected actions | Result relation |
|---|---:|---:|---:|---:|---:|---|
| W1 turtle star (36 steps) | 13 | 185 | 72 | 185 | 72 | identical count |
| W2 music pattern (8 notes ×2) | 21 | 58 | 16 | 58 | 8 | **different by design** |
| W3 invalid middle (`turn 999`) | 7 | 7 | 3 | 7 | 3 | plans contain invalid action |

- **Validation timing contrast (W3):**
  - Action-value plan: validation rejected the plan with `BOUND:turtle.turn` and
    **executed 0 actions** (1 action had been validated before the bad one).
  - Direct effect handler: executed **1 action** before rejecting the bad operation.
  - Policy denial (`allowedOps` only forward): plan executed **0**; direct handler executed **1**.
  - A schema-valid plan whose executor throws at index 1 still fails at runtime after 1
    action (`status: failed`, `executed: 1`): pre-validation covers schema/policy, not
    executor reliability. [EXPERIMENTAL: P3]
- **Collect handler = planning.** The collect handler recorded operations and resumed once;
  for W1 and W3 its recorded action list matched the pure action-value plan exactly. This
  supports treating action-value planning as a *collect handler* over capability operations.
  [EXPERIMENTAL: P3]
- **Reification difference (W2).** In pure action-value mode, `flatten([notes, reverse(notes)])`
  is a value expression that duplicates the 8 planned actions into 16. In direct-effect
  mode, effects happen when `notes` is constructed (8 effects), and reversing the resulting
  unit list does not replay them. Action values are therefore more suitable for
  rearrange/duplicate/simulate-before-execute planning; direct effects are
  construction-ordered and cannot be validated as a whole. [EXPERIMENTAL: P3]

### Interpretation
- Algebraic effects with one-shot handlers are a useful **host-side interpretation
  technique** (collect = plan, simulate = dry-run, deny = refuse), but general multi-shot
  continuations conflict with Simon's fail-closed, bounded, pre-validated plan model unless
  explicitly budgeted and represented as finite search.
- Multi-shot choice was implementable via a CPS handler (2 independent `choose([2])` →
  **4 outcomes**, 6 branch attempts) and the pure core can express the same finite
  enumeration with explicit `map`/`flatten` lists. CPS evaluator + handlers were ~42 LOC vs
  32 LOC for the direct pure evaluator; collect handler 11 LOC; choose handler 18 LOC; timing
  overhead on these tiny workloads was ~1.07–1.23× (indicative). This is a small prototype
  and does not measure Koka-style native handler compilation. [EXPERIMENTAL: P3]
- **Recommendation nuance:** keep action values as the default semantic core; document the
  handler correspondence; allow only host-side/test interpretations, not user-facing
  multi-shot continuations in the kernel.

---

## 4. Compositional semantics and bounded evaluation

### Established background
- Size-change termination (Lee/Jones/Ben-Amram 2001) and total functional programming
  (Turner; type-based termination) provide principled ways to admit recursive definitions
  that terminate by well-founded descent. [ESTABLISHED]
- Fuel/gas metering is orthogonal: a terminating function can still take exponential time.
  [ESTABLISHED]

### Experimental evidence (P6 bounded)
Prototype natural-number language with partial predecessor `sub1` and lexicographic measure
annotations.

- Checker accepted `plus` (measure `[a]`), `mult` (`[a]`), `fib` (`[n]`) and Ackermann
  `ack` (`[m,n]`), including the nested call `ack(m-1, ack(m, sub1(n)))`; rejected
  `loop(x)=loop(x)` (`NO_STRICT_DECREASE`), `grow(x)=grow(add1(x))`
  (`NOT_NON_INCREASING:x`), `swap(a,b)=swap(b,a)` (`NOT_NON_INCREASING:a`), and mutual
  `evenBad`/`oddBad` (`MUTUAL_FORBIDDEN`). Core checker ~50 LOC (compareArg 13,
  collectCalls 10, checkFunction 27). Checked 9 functions in ~0.013 ms median (indicative).
  [EXPERIMENTAL: P6]
- Evaluation results matched expectations: `plus(3,4)=7`, `mult(3,4)=12`, `fib(10)=55`,
  `ack(2,3)=9`. [EXPERIMENTAL: P6]
- **Fuel boundary:** `fib` passes the termination checker yet exceeds a 50,000-step budget:
  `fib(10)` = 1,501 steps; `fib(15)` = 16,767; `fib(18)` = 71,065 (exceeds 50k);
  `fib(20)` = 186,070. Fuel metering overhead at `fib(15)` was ~1.04–1.08× in the JS
  microbenchmark (indicative). [EXPERIMENTAL: P6]

### Interpretation
- Banning recursion entirely (SIMON-001 current rule) is safe but leaves expressive power
  on the table for nested/inductive data (tree folds, fractal/recursive geometry, recursive
  music patterns). Allowing **self-recursion with a static lexicographic measure** is a
  small checker addition (~50 LOC in prototype) and shifts rejection to non-decreasing
  definitions. [EXPERIMENTAL: P6 → HYPOTHESIS for full Simon]
- The checker does **not** prove totality: `sub1(0)` errors; base-case coverage is not
  checked. It checks termination under partial predecessor semantics. Mutual recursion is
  forbidden conservatively. Total correctness would need pattern matching/inductive types
  or explicit precondition checking later.
- **Keep fuel regardless.** Termination is about *what* executes; fuel/allocation caps are
  about *how much* the host is willing to spend. Both mechanisms are needed.

---

## 5. Array/concatenative vs list/combinator styles

### Established background
- APL/J/K/BQN treat operations as aggregate and lift over arrays; Remora formalises static
  rank polymorphism with a restricted dependent shape index language, and proves shape
  errors cannot occur at runtime in well-typed programs. [ESTABLISHED]
- Concatenative languages (Forth/Joy/Factor) compose functions by concatenation on a stack;
  Factor adds typed stack effects; point-free/tacit programming removes variable binders.
  [ESTABLISHED / DESIGN EVIDENCE]
- Futhark shows that second-order array combinators can achieve high performance with
  fusion; user-defined operations the compiler cannot analyse lose optimisations.
  [ESTABLISHED performance work]

### Experimental evidence (P5 arraylang)
Six identical workloads in list/combinator style vs a rank-lifted array evaluator (binary
ops lift elementwise with scalar extension; reductions over arrays); results were equal on
all six (`equalResult: true`).

| Workload | List AST nodes → Array | Source bytes (list → array) | Eval steps (list → array) | Array shape checks |
|---|---:|---:|---:|---:|
| vectorNorm | 15 → 8 | 44 → 18 | 25 → 5 | 1 |
| scaleMatrix | 14 → 4 | 43 → 5 | 27 → 3 | 3 |
| matrixAdd | 16 → 4 | 63 → 5 | 24 → 3 | 3 |
| turtleCoords36 | 16 → 11 | 45 → 27 | 220 → 7 | 2 |
| musicPattern8 | 14 → 9 | 37 → 19 | 44 → 6 | 2 |
| normalizeMatrix | 21 → 11 | 60 → 22 | 51 → 7 | 6 |

Scalar primitive operation counts were identical between styles (same arithmetic work);
source byte and AST node reductions come from removing explicit `map` loops/closures and
writing whole-array expressions such as `M * 2` and `(M - mean(M)) / std(M)`. [EXPERIMENTAL: P5]

- An intentional shape mismatch (`xs + [1,2,3]`) threw
  `rank/length mismatch: 4 vs 3` in array mode; list mode has no shape concept. Runtime
  checks catch this only when executed; Remora-style static rank/shape checking would
  reject it at compile time but requires a dependent index language and more type-system
  machinery. [EXPERIMENTAL: P5 + ESTABLISHED Remora]
- Concatenative versions also matched results:
  - vectorNorm: 6 tokens (including quotation), 1 shuffle word, 22 bytes:
    `[ dup * ] map sum sqrt`
  - scaleMatrix: 6 tokens, 0 shuffles, 19 bytes: `[ [ 2 * ] map ] map`
  - turtleCoords36: 9 tokens, 0 shuffles, 47 bytes:
    `36 range [ 0.17453292519943295 * cos 40 * ] map`
  - musicPattern8: 8 tokens, 0 shuffles, 27 bytes:
    `8 range [ 12 mod 60 + ] map`
  Concatenative programs have no variable binders, so canonicalisation has no
  alpha-renaming step; quotation nesting is the only structure. [EXPERIMENTAL: P5]

### Interpretation
- Rank-polymorphic array operations are the clearest candidate for a **shared abstraction
  across mathematics, graphics and music**: linear algebra, coordinate transforms, signal
  vectors, pitch/time grids can all be expressed as array expressions, and elementwise
  lifting eliminates repetitive loops. [HYPOTHESIS, strong experimental support]
- **Do not start with Remora-level dependent shape types.** Runtime shape checks are cheap
  and simple; static shape checking can be added later if shape errors prove common in
  evaluation or if host code needs guaranteed bounds. [HYPOTHESIS]
- **Do not adopt concatenative stack syntax as Simon's primary surface.** In these fixtures
  it is compact and avoids binders, but general programs need stack shuffles (`dup`,
  `swap`, `over`, `rot`, `drop`) and implicit arity reasoning, which is a known burden for
  humans and an untested burden for small models. Keep point-free/tacit combinators as an
  optional surface or music-pattern notation idea, not the foundation. [HYPOTHESIS;
  readability/model effect not measured]
- Our array prototype is an interpreter with no fusion/GPU backend; the evaluation-step
  reduction is interpreter overhead plus program shape, not a claim of native performance.
  Futhark evidence suggests real performance depends on fusion/compilation of array
  combinators. [ESTABLISHED external + EXPERIMENTAL prototype]

---

## 6. Semantic compression and inference economy

### Experimental evidence (P4 compression)
- Actual SIMON-001 examples (`examples/w1..w6`) measured with deterministic proxies:
  w1 367 B / 107 lexemes / 243 B deflate; w2 659 / 177 / 349; w3 802 / 212 / 373;
  w4 1,018 / 271 / 423; w5 1,293 / 345 / 548; w6 373 / 104 / 243. [EXPERIMENTAL: P4]
- Array vs list surface fixtures: array text was 0.08–0.60× the bytes and 0.12–0.57× the
  lexemes of list text (e.g., matrixAdd 63 B → 5 B; scaleMatrix 43 → 5; turtleCoords 45 → 27;
  normalizeMatrix 60 → 22). [EXPERIMENTAL: P4]
- Hash-consed DAG vs tree canonical serialisation on repeated-subexpression programs:
  - 2 copies: 21 occurrences / 7 unique; tree JSON 554 B vs DAG JSON 196 B (0.354×);
  - 10 copies: 101 / 7; 2,682 B vs 212 B (0.079×);
  - 50 copies: 501 / 7; 13,322 B vs 292 B (0.022×);
  - 200 copies: 2,001 / 7; 53,222 B vs 592 B (0.011×).
  Sharing is powerful when structure repeats; ordinary small programs shared only 6–13% in
  P1. [EXPERIMENTAL: P4]
- Metric sensitivity: an illustrative inline-vs-helper pair was 92 B / 51 lexemes / 52 B
  deflate inline vs 75 B / 37 lexemes / 70 B deflate helper. Bytes and lexemes favour the
  helper; deflate favours the repetition in the inline text. There is no single proxy. [EXPERIMENTAL: P4]
- Toke's third-party published measurements show the same danger at LLM scale: under one
  tokenizer (`cl100k_base`), toke cost 1.30–1.34× Python tokens; canonical v0.4 reduced
  tokens 24.6% within toke; 100% compile pass did not mean functional correctness
  (55.6% curated; 37.5% compile / ~2.2% fully correct over 1,748 corpus programs).
  [THIRD-PARTY MEASUREMENT] This reinforces: (a) never compare tokens across tokenizers;
  (b) canonical form helps within a language; (c) compiler/type verification is necessary
  but not sufficient for correct programs.

### Interpretation
- The best "semantic compression" for Simon is not glyph golf or a custom tokenizer. It is:
  1. one canonical form per construct,
  2. structural sharing/hash-consing for repeated subterms,
  3. typed holes/expected-type propagation to shrink generation search,
  4. composable array/combinator abstractions that remove boilerplate, and
  5. stable machine-readable diagnostics for repair loops.
  [HYPOTHESIS, supported by P2/P4 and toke/Lingo evidence]
- Library abstraction reduces description length but adds indirection and can hurt
  compressibility; LILO-style library learning is interesting but too heavy for the kernel.
  [HYPOTHESIS / SPECULATION]

---

## 7. Evaluation against the programme criteria

Ratings are qualitative (`++` strong, `+` good, `0` neutral/unknown, `-` weakness) for
Simon's current scale; they are judgements from the evidence above, not measurements.

| Mechanism | Simplicity | Expressive power | AI programmability | Performance | Interoperability | Licence/maintainability |
|---|---|---|---|---|---|---|
| Canonical core IR + alpha hash-consing | ++ | + | ++ | + (sharing/patching) | + (JSON/binary exchange) | ++ zero-dep |
| Bidirectional types + typed holes | + (already partly present) | + | ++ (expected types, repair) | + | + | ++ |
| Action-value capabilities + host validator | ++ | + for effects | ++ (pre-validated plans) | + | ++ (data plans) | ++ |
| Checked structural recursion + fuel | + (~50 LOC prototype) | ++ (inductive recursion) | + | + (fuel overhead small) | + | + (needs totality follow-up) |
| Rank-polymorphic arrays | + for core lifting | ++ for math/graphics/music | + (authoritative whole-array ops) | + at interpreter level; ++ with fusion/compiler | + | + (runtime shape checks; static rank later) |
| Concatenative stack surface | + grammar, but - usage | + point-free | 0/- untested for models | + | 0 | + |
| General algebraic effects with continuations | - (CPS complexity) | ++ | 0/- (harder validation) | 0 | + | - for tiny kernel |
| General user macros / scope sets | - to implement | ++ | ? | 0 | + | - initially; scope sets if ever needed |
| Full dependent shapes (Remora) | - (type system cost) | ++ safety | 0 | + | + | - for Round 1 |

---

## 8. Hypotheses rejected or narrowed this round

1. **"One canonical hash gives semantic identity."** Rejected: our hash is alpha-structural
   only. Semantic equivalence needs laws/normalisation/e-graphs, which are separate.
2. **"Canonical JSON is a compact machine form."** Rejected: tree JSON is verbose; sharing
   compresses repeated structure, but a compact binary/node-table format would be needed
   for wire economy.
3. **"Algebraic effects supersede action values."** Narrowed: one-shot collect handlers are
   semantically the planning step; multi-shot continuations add expressive power but break
   pre-validation/boundedness unless explicitly budgeted and are heavier. Action values are
   the better default for Simon's host authority model.
4. **"Recursion must be banned for boundedness."** Rejected as too strong: statically checked
   structural/lexicographic recursion can admit useful total functions; fuel is still
   required for cost bounds. Totality checking remains future work.
5. **"Point-free/concatenative syntax is the AI-first answer."** Not supported by evidence:
   our concatenative snippets are compact and binder-free, but this was not tested with
   models, and stack shuffling burden is real; keep as optional notation, not primary.
6. **"Glyph/tokenizer golf is the main semantic compression lever."** Rejected: toke's
   corrected data shows tokenizer-specific effects and cross-tokenizer errors; canonical
   structure, sharing, types and abstraction matter more, and must be measured under one
   tokenizer.
7. **"Type checking guarantees generated code works."** Rejected: toke's 100% compile vs
   55.6% functional (and lower corpus floor) shows compile checks are necessary but not
   sufficient; execution tests and repair loops remain necessary.

## 9. Open questions and weak points

- No LLM generation/repair measurements were possible without a model endpoint; whether
  typed holes/expected types measurably help small models on Simon source is untested here
  (supported only by external PLDI 2025 evidence on TypeScript/other languages).
- No BPE counts were measured; only bytes/lexemes/deflate. Cross-language token comparisons
  need a shared tokenizer and are easy to get wrong (toke's withdrawn claim).
- Canonical representation for macros/hygiene was not prototyped; scope sets are a known
  design if macros are added.
- Termination checker is partial/total-only-pending: base-case/totality and mutual
  recursion need a deliberate design before adoption.
- Array prototype handles only homogeneous nested arrays (rank ≤2 tested, general recursion
  supports more in principle) and has no fusion/streaming/static shape checking; memory
  cost of naively materialised intermediates is unmeasured.
- Effects prototype uses a JS Symbol tag for action unforgeability, not Simon's full
  contract/JSON boundary; timing overhead is microbenchmark-only.
- Exact arithmetic (rationals/bigints), continuous time, and colour/geometry representations
  were not designed; they are delegated as questions to the other disciplines.
