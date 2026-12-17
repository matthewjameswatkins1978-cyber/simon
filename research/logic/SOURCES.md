# SIMON-LOGIC-001 — Sources

Evidence labels: **ESTABLISHED** (peer-reviewed theory / long-standing result),
**THIRD-PARTY MEASUREMENT** (reported by an external project/paper, not independently
rerun here), **DESIGN EVIDENCE** (implementation claims/docs), **INTERNAL** (prior Simon
provenance, not independently verified in this round).

Licence notes are recorded to guide reuse. Where a licence was not verified in this round,
say so and treat the project as design evidence only.

## 1. Lisp, Scheme, Racket, Clojure and modern descendants

- **McCarthy, J. (1960), "Recursive Functions of Symbolic Expressions and Their Computation
  by Machine, Part I", CACM 3(4).** ESTABLISHED. URL:
  https://www-formal.stanford.edu/jmc/recursive.pdf — origin of S-expressions, `eval`,
  homoiconicity and Lisp's tiny universal core. Relevant as the historical baseline for
  code-as-data and canonical symbolic forms; does not imply S-expression surface syntax
  must be adopted.
- **Scheme reports (R5RS/R7RS).** ESTABLISHED. URL: https://standards.scheme.org/ —
  minimal core, lexical scoping, first-class procedures, tail calls, syntactic extension.
  Relevant to the "small composable core" principle and to what closures/macros imply.
- **Flatt, M. (2016), "Binding as Sets of Scopes", POPL 2016.** ESTABLISHED. URL:
  https://users.cs.utah.edu/plt/publications/popl16-f.pdf — hygienic macro expansion via
  scope sets rather than renaming. Simpler, more uniform binding model; relevant if Simon
  ever admits user macros, and to identifier binding generally.
- **Rhombus (Racket; OOPSLA 2023 paper and docs).** Paper: "Rhombus: A New Spin on Macros
  without All the Parentheses" https://users.cs.utah.edu/plt/publications/oopsla23-faadffggkkmppst.pdf;
  binding model docs https://docs.racket-lang.org/rhombus-model/id-model.html (fetched).
  DESIGN EVIDENCE / peer-reviewed language design. Relevant: surface syntax can be
  human-readable and non-parenthesised while sharing Lisp-style macro/scope semantics.
  Licence: MIT OR Apache-2.0 (Racket/Rhombus docs; some runtime components LGPL-3.0, not
  copied).
- **Hickey, R. (2020), "A history of Clojure", PACMPL 4(HOPL).** ESTABLISHED history.
  URL: https://dl.acm.org/doi/10.1145/3386321 — persistent immutable data structures,
  value equality, data-oriented design. Relevant to immutable values, records/lists and
  structural hashing.
- **Clojure reference: Transducers and Data Structures.** DESIGN EVIDENCE. URLs:
  https://clojure.org/reference/transducers and https://clojure.org/reference/data_structures
  (Fetched transducers reference). Relevant: composable algorithmic transformations
  independent of input/output context; a possible alternative to closure-heavy combinators.
  Licence: EPL-1.0 commonly; not verified in this round—verify before code reuse.

## 2. Array and concatenative programming

- **Iverson, K. E. (1962), "A Programming Language".** ESTABLISHED. Background summary:
  https://en.wikipedia.org/wiki/APL_(programming_language) and
  https://www.computinghistory.org.uk/sec/2112/APL-(A-Programming-Language). Origin of
  APL's array/aggregate operations and notation; no loops or recursion needed for many
  programs.
- **Slepak, J., Shivers, O., Manolios, P. (2014), "An Array-Oriented Language with Static
  Rank Polymorphism", ESOP 2014, LNCS 8410.** ESTABLISHED semantics/type theory.
  URLs: https://link.springer.com/chapter/10.1007/978-3-642-54833-8_3 and
  https://www.ccs.neu.edu/~jrslepak/esop14-full.pdf — Remora: functions lift over cells;
  dependent index language of natural numbers/shapes; static progress/preservation; types
  determine implicit iteration structure.
- **Shivers, O., Manolios, P., "The Semantics of Rank Polymorphism" (extended work).**
  ESTABLISHED. URL: https://ar5iv.labs.arxiv.org/html/1907.00509 (fetched substantial
  text). Key details: APL/J/K/FISh lineage; type-driven lifting; static rank/shape checking
  eliminates runtime shape errors; partial type erasure identifies residual runtime type
  information; critique of APL's value-dependent parsing and limited arity/atoms.
- **BQN documentation: Cells and Rank, Tacit programming, Primitives.** DESIGN EVIDENCE.
  URLs: https://mlochbaum.github.io/BQN/doc/rank.html,
  https://mlochbaum.github.io/BQN/doc/tacit.html, https://mlochbaum.github.io/BQN/doc/primitive.html
  — modern array language with explicit rank/cells modifiers and point-free composition.
  Licence: ISC (fetched from `mlochbaum/BQN` LICENSE).
- **Futhark performance papers/docs (ICFP 2016 "Gotta Go Fast" and comparison paper).**
  ESTABLISHED performance evidence for functional array languages. URLs:
  https://futhark-lang.org/publications/icfp16.pdf,
  https://futhark-lang.org/performance.html — map/reduce (SOACs) and fusion; relevant to
  the performance case for bulk array operations, and to the cost of user-defined
  functions the compiler cannot analyse.
- **Joy, Factor, Forth, concatenative languages.** DESIGN EVIDENCE. Sources:
  Joy mirror https://www.kevinalbrecht.com/code/joy-mirror/joy.html; Factor
  https://www.factorcode.org/ and FAQ
  https://concatenative.org/wiki/view/Factor/FAQ/What%27s%20Factor%20like%3F;
  concatenative wiki https://www.concatenative.org/wiki/view/Retro. Key mechanism:
  concatenation of functions on a stack replaces application; quotations enable point-free
  composition; Factor adds stack-effect declarations and richer combinators. Licences:
  Factor BSD-2-Clause (fetched LICENSE), Joy original/hosted license unclear ("Other" on
  Wodan58/Joy)—avoid code reuse; ideas only.

## 3. Bidirectional typing, generation and holes

- **Dunfield, J., Krishnaswami, N. (2021), "Bidirectional Typing", ACM Computing Surveys
  54(5):98.** ESTABLISHED survey. DOI: 10.1145/3450952; arXiv:1908.05839. Fetched abstract.
  Checking vs synthesis modes; checking enables features with undecidable inference;
  synthesis reduces annotation burden; improved error locality. Core basis for typed holes
  and expected-type propagation.
- **Pierce, B., Turner, D. (2000), "Local Type Inference", ACM TOPLAS 22(1).** ESTABLISHED
  (surveyed in Dunfield & Krishnaswami). Origin of practical local bidirectional
  inference; relevant to Simon's explicit-signature/inferred-local-binding choice.
- **Mündler, N., He, J., Wang, H., et al. (2025), "Type-Constrained Code Generation with
  Language Models", PLDI 2025 / PACMPL.** THIRD-PARTY MEASUREMENT. DOI:
  10.1145/3729274; arXiv:2504.09246 (fetched abstract). Prefix automata plus search over
  inhabitable types; reports compilation errors cut by more than half and significant
  functional-correctness gains on HumanEval/MBPP across models for synthesis, translation
  and repair. Direct external evidence that type constraints during decoding matter.
- **Omar, C., Voysey, I., Hilton, M., Aldrich, J., Hammer, M. (2017), "Hazelnut: A
  Bidirectionally Typed Structure Editor Calculus", POPL 2017.** ESTABLISHED.
  URL: https://popl17.sigplan.org/details/POPL-2017-papers/2/Hazelnut-A-Bidirectionally-Typed-Structure-Editor-Calculus
  (abstract fetched). Typed structure editing with holes; cursor/zipper; ill-typed edits
  are wrapped in holes to defer consistency checks; Agda-mechanised metatheory.
- **Omar, C., et al. (2019), "Live Functional Programming with Typed Holes", POPL 2019.**
  ESTABLISHED. URL:
  https://popl19.sigplan.org/details/POPL-2019-Research-Papers/13/Live-Functional-Programming-with-Typed-Holes
  (search result). Maximal liveness invariant: incomplete programs retain editor services
  via typed holes. Relevant to Simon's incomplete/valid/invalid states and repair loop.
- **toKE (tokelang.dev) — AI-oriented canonical language experiment.** DESIGN EVIDENCE /
  THIRD-PARTY MEASUREMENT. URL: https://tokelang.dev/ and
  https://www.tokelang.dev/docs/about/canonical/ (fetched). 14 keywords, 59-character
  alphabet, backtrack-free grammar with bounded lookahead, one canonical form per
  construct. Published measured correction: under one shared tokenizer (`cl100k_base`),
  toke cost **1.30–1.34× the tokens of equivalent Python** (not fewer); rewriting 60 tasks
  into canonical v0.4 reduced them from 6,347 to 4,787 cl100k tokens (**24.6%** within the
  same language); compile Pass@1 (100% curated) did not imply functional correctness
  (55.6% curated; 37.5% compile / ~2.2% fully correct over 1,748 corpus programs). Licence
  not verified—design/measurement evidence only.
- **Lingo (lingo-lang.org).** DESIGN EVIDENCE. URL: https://lingo-lang.org/ (fetched).
  Combines effects in types, capability passing, refinement types, content-addressed code,
  machine-first JSON diagnostics, one canonical form, deterministic virtual time/seeded
  random. Vendor claims, not independently verified. Licence not verified—design evidence
  only.

## 4. Canonical representations, e-graphs, content addressing

- **De Bruijn, N. G. (1972), "Lambda calculus notation with nameless dummies..."**
  ESTABLISHED. Nameless canonical representation for alpha-equivalence. Basis for our
  alpha-insensitive canonicalisation prototype.
- **Abel, A., "Normalization by Evaluation" (habilitation/teaching notes).** ESTABLISHED
  method. URL: https://www.cse.chalmers.se/~abela/habil.pdf — canonical normal forms via
  evaluation; useful if Simon later needs semantic rather than alpha-structural identity.
- **Nelson, G. (1980) e-graphs; Tate et al. (2009) equality saturation; Willsey, M.,
  Nandi, C., Wang, Y. R., Flatt, O., Tatlock, Z., Panchekha, P. (2021), "egg: Fast and
  Extensible Equality Saturation", POPL 2021.** ESTABLISHED. DOI: 10.1145/3434304;
  arXiv:2004.03082; https://egraphs-good.github.io/ (abstract fetched). Congruence-closed
  equivalence classes, hash-consing, rebuilding, e-class analyses; relevant to future
  rewrite/canonicalisation and compact equivalent-program representation, not required in
  Round 1 core. Licence: MIT (fetched LICENSE, Copyright 2019 Max Willsey).
- **Unison docs, "The big idea" / content-addressed code.** DESIGN EVIDENCE. URL:
  https://www.unison-lang.org/docs/the-big-idea (fetched). Definitions keyed by hash of
  AST; renames are free; but hash equality is structural, and semantic equivalence needs
  explicit equivalences/normalisation. Licence: MIT per repository LICENSE fetched
  (manual reports differ; verify before reuse).

## 5. Effects, handlers and capabilities

- **Plotkin, G., Pretnar, M. (2009/2013), "Handlers of Algebraic Effects" / LMCS.**
  ESTABLISHED. Algebraic operations + handlers; handling reinterprets effects. Cited via
  Pretnar tutorial and PLS Lab overview.
- **Pretnar, M. (2015), "An Introduction to Algebraic Effects and Handlers", ENTCS 319.**
  ESTABLISHED tutorial. DOI: 10.1016/j.entcs.2015.12.003; URL:
  https://www.eff-lang.org/handlers-tutorial.pdf. Operational semantics, type/effect system,
  reasoning, pointers to literature.
- **Koka (Leijen et al.) — row-polymorphic effect types and handlers; Perceus.** DESIGN
  EVIDENCE / ESTABLISHED implementation research. URLs: https://koka-lang.com/ (general);
  Perceus paper https://xnning.github.io/papers/perceus.pdf (fetched via search:
  Reinking, Xie, de Moura, Leijen, "Perceus: Garbage Free Reference Counting with Reuse").
  Relevant: effect types/handlers can be practical and fast; also show handler machinery
  and runtime sophistication beyond a tiny kernel. Licence: Apache-2.0 (fetched LICENSE).
- **Dennis, J. B., Van Horn, E. C. (1966), "Programming Semantics for Multiprogrammed
  Computations", CACM.** ESTABLISHED. Origin of capabilities as protected references.
- **Miller, M. S. (2006), "Robust Composition" (PhD thesis); Miller & Shapiro (2003),
  "Paradigm Regained"; Miller, Yee, Shapiro (2003), "Capability Myths Demolished".**
  ESTABLISHED. URLs: http://www.erights.org/elib/capability/ode/ode-capabilities.html,
  https://pdos.csail.mit.edu/6.828/2004/readings/miller03paradigm.pdf,
  https://flint.cs.yale.edu/cs428/doc/cap-myth.pdf. Object-capability model: authority is
  held by unforgeable references; relevant to Simon's no-ambient-authority and
  host-owned manifests/grants.
- **Interaction trees / free monads.** ESTABLISHED (search result). URL:
  https://www.cis.upenn.edu/~stevez/papers/XZHH+20.pdf — effectful computations as
  coinductive free-monad-like trees for verified semantics. Relevant as theoretical
  framing for "programs denote request trees interpreted by a host", but heavier than
  Round 1 needs.

## 6. Termination and bounded evaluation

- **Lee, C. S., Jones, N. D., Ben-Amram, A. M. (2001), "The Size-Change Principle for
  Program Termination", POPL 2001.** ESTABLISHED. URL:
  https://www.ccs.neu.edu/home/pete/courses/Formal-methods/2008-Fall/readings/lee01sizechange.pdf
  — termination from size-change graphs; basis for lexicographic structural measures
  prototyped here (simplified).
- **Turner, D. (2004), "Total Functional Programming".** ESTABLISHED. Discussed via
  https://repository.rit.edu/cgi/viewcontent.cgi?article=1123&context=theses (Voelker,
  "Practical programming with total functions", RIT, 2015). Total functions, inductive
  data, structural recursion; relevant to allowing checked recursion without losing
  totality.
- **Abel, A. (2004), "Termination Checking with Types", RAIRO-ITA.** ESTABLISHED. URL:
  https://www.cse.chalmers.se/~abela/rairo04.pdf — type-based termination with sized
  inductive types; future direction if Simon wants richer inductive data.
- **Fuel/gas metering.** ESTABLISHED engineering technique (EVM gas, host resource caps,
  SIMON-001's own fuel evaluator). Relevant because termination and cost bounds are
  independent concerns.

## 7. Semantic compression, library learning and measurement economy

- **Rissanen (1978) MDL / Solomonoff (1964) algorithmic probability / Kolmogorov
  complexity.** ESTABLISHED conceptual background for description length; not directly
  applied numerically here.
- **Gilbert, H., Sandborn, M., Schmidt, D. C., et al. (2023), "Semantic Compression With
  Large Language Models", arXiv:2304.12512.** EARLY RESEARCH. URL:
  https://ar5iv.labs.arxiv.org/html/2304.12512v1 — LLMs doing semantic compression and
  recall of compressed representations; evidence is preliminary, not a canonical result.
- **Grand, G., et al. (2024), "Lilo: Learning Interpretable Libraries by Compressing and
  Documenting Code", ICLR 2024 / arXiv:2310.19791.** EARLY RESEARCH. URL:
  https://arxiv.org/html/2310.19791v4 — program library learning by compression (Stitch)
  plus LLM documentation; relevant to abstraction extraction as semantic compression, but
  search over abstractions is expensive and not needed in Round 1.
- **Shihao Ji et al. (2025), "Enhancing Large Language Model Efficiency via Symbolic
  Compression: A Formal Approach Towards Interpretability", arXiv:2501.18657.** EARLY/
  SPECULATIVE. URL: https://arxiv.org/abs/2501.18657 — proposes combinatory-logic/
  information-theoretic framing; treat as hypothesis-generating, not established.
- **Our own P4 measurement caveat.** Tokenizer-lane error is documented by toke's published
  correction (above): the same program can look 42% shorter or 30% longer depending on
  which tokenizer counts which side. Therefore bytes/lexemes/deflate are reported only as
  proxies, never as BPE counts.

## 8. Music, graphics and shared abstractions (Round 1 pointers)

- **TidalCycles / Tidal (Alex McLean et al.).** DESIGN EVIDENCE. URLs:
  https://tidalcycles.org/docs/patternlib/tutorials/workshop,
  https://en.wikipedia.org/wiki/TidalCycles, https://hackage.haskell.org/package/tidal.
  Patterns as time-varying functions over rational time, mini-notation, polyrhythm.
  Licence: GPL-3.0-only (fetched). Do not copy code into permissively licensed Simon
  without review; ideas only.
- **Logo/turtle graphics lineage and SIMON-001 turtle capabilities.** INTERNAL + general
  background; the kernel's `turtle.forward/turn/down` workloads are the current graphics
  baseline. Futhark/SOAC array results above are the performance pointer for GPU-style
  graphics kernels.
- **Prior internal Simon provenance (`docs/RESEARCH.md`).** INTERNAL. References Pepin,
  Tethers, Toolglass/Tortoise, Mog, ilo, X07, Edict, AILANG, Hazel, Lua/Wren, CEL/Starlark,
  Elm, Scheme, APL/J/K, Joy/Forth, TidalCycles/Strudel, Wasmtime/Erlang. Treated as prior
  internal decisions, not independently verified external claims; this round's external
  sources were checked separately.

## 9. Reference licence summary

| Project | Licence (verified source) | Reuse posture |
|---|---|---|
| egg | MIT (LICENSE fetched) | Ideas/data structures; small code reuse possible with notice |
| Koka | Apache-2.0 (LICENSE fetched) | Design reference; no runtime dependency |
| Unison | MIT per repo LICENSE (manual reports differ) | Design reference; verify before reuse |
| BQN | ISC (LICENSE fetched) | Design reference |
| Factor | BSD-2-Clause (LICENSE fetched) | Design reference |
| Racket/Rhombus | MIT OR Apache-2.0; runtime components LGPL-3.0 | Design reference only |
| Tidal | GPL-3.0-only (fetched) | Ideas only; avoid copying code |
| Clojure | EPL-1.0 commonly; not verified here | Verify before reuse |
| Joy | Unclear/BSD reported; not verified | Ideas only |
| toke / Lingo | Not verified | Design/measurement evidence only; no code reuse |
| Academic papers | Copyright authors/publishers | Cite ideas; no code copied |
