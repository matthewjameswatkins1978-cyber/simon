# The making of Simon — a Toolglass development journal
**Working editorial sourcebook, not publication-ready copy.** Started 18 December 2026. Matthew Watkins (originator, creative director), Lucy (research, design coordination and independent review), Antigravity (implementation), Gemini (second opinion), Pi research agents (independent experiments). Preserve actual evidence and attribution, including failed approaches. This records the conversation's origin account and development up to the first consolidation pause; add dated entries, do not rewrite historical uncertainty into certainty. The public project is MIT-licensed; confirm final contributor credits from repository records before publication.

## 1. Where the idea came from — 17 December 2026
Matthew was thinking about Toolglass, our online magazine, and the creative tools already being embedded in it: a turtle-style drawing environment and a music program. What if we put a very small AI-first programming language directly into Toolglass, and could make things happen through it instead of writing JavaScript for each interactive exhibit?

The original direction was an extraordinarily compact, powerful language inspired by the ideas of Pippin/Pepin and Tethys/Tethers (confirm spelling and specific projects before publication), with something approaching the small footprint and practical embedded feel of MicroPython. Matthew named it Simon. The founding idea was not to abandon human programmers, but to make the language unusually easy for AI to understand, generate, inspect and repair, while still being pleasant to write by hand.

We wanted a computational kernel plus a disproportionately rich vocabulary: mathematics, sound, graphics and animation. The phrase Matthew used as the idea developed was **an ultra-modern Lisp**. This means a design influence—small composable concepts, interactive experimentation and a powerful vocabulary—not that Simon is a Lisp dialect.

The editorial context is important: Toolglass was also developing a two-part article called *Syntax for Another Species*, on programming languages designed with AI in mind. The relationship between the two ideas should be confirmed from Matthew's recollection, not assumed to be a causal origin.

## 2. The magazine that readers could program
Matthew likened the idea to type-in programs in 1980s computing magazines. Instead of merely reading about computation, people could modify the program on the page, change parameters, make art, alter music or run experiments, with the results appearing immediately. The analogy is historical and cultural, not a proposal to reproduce an existing proprietary interface.

Toolglass gives the language a real test: readable interactive articles, editable exhibits, reader-created experiments, sensible resource limits and no unnecessary permissions. A small embedded language can make these experiences share the same tools instead of each exhibit becoming another custom JavaScript application. Browser host code still exists; Simon is intended to express the creative behavior and plan host actions, not eliminate every line of JavaScript.

The idea of **Glass ’78**, a fictional retro computer for making games, music and art, came out of the same discussion. Late-1970s character, a friendly command prompt, 2D objects, a four-track sound system and modern capabilities underneath. The aesthetic is nostalgia; the goal is to make creation easy today. Glass ’78 remains a project proposal, not a completed computer.

## 3. From ideas to an interpreter
We looked at AI-oriented language approaches, functional programming, Lisp, bounded execution, typed values and capability security. Gemini challenged the early design; one particularly productive decision was to make capability actions immutable descriptions rather than execute effects during evaluation. Small named functions and built-in combinators avoid the complexity of general closures. A deterministic sequential reference evaluator lets us compare future optimizations against something precise.

Early Simon concepts: finite numbers, booleans, text, lists and records; functions, event handlers, immutable state, plans and validated host execution. Strong diagnostics, typed holes and revision-bound editing were designed from the beginning rather than added as a chatbot veneer.

The first TypeScript spike progressed through SIMON-001 to -003: multiple surface syntaxes, initial turtle/music/counter/physics/data/repair benchmarks and an optional structured IR. Reported 28, then 38, then 49 passing production tests. Early runtime/core package size and token targets drove decisions, but live model benchmarks remained unrun. See individual receipts. MIT chosen after discussing MIT vs Apache 2.0. The engine was built and maintained as an original project; research influences should be cited, not described as copied code without provenance.

## 4. Finding Simon's creative character
The four Pi research lanes explored logic/language design, mathematics, graphics and music. Matthew commissioned independent experiments—including deliberately exploratory mathematics with Muse Wonder—and Lucy synthesized only ideas that fitted. Other models used across lanes included DeepSeek, Mimo and Muse family models; exact model-to-round attribution should be verified against research receipts.

A+ syntax (ordinary calls, arithmetic, records, pipes, shorthand and closed updates) was followed by Simon-P: expression-bodied functions, half-open ranges, explicit exact rational literals and timed segments. The discussion with Gemini clarified that `1/4r` is an exact rational, unlike ordinary division, and `@` has one meaning: duration. No string-embedded mini-language was needed. This gave music, graphics and animation a common pattern vocabulary. A Euclidean rhythm drove the cross-media exhibit's geometry, tuned Web Audio notes and synchronized animation from one transformed pattern. Browser tests established scheduling, rendering and controls; they did not establish subjective audio quality.

The early screenshot and working exhibit were the moment the abstract idea became visibly useful: the magazine could contain a piece of software the reader actually plays with. Later examples included 3:4 polyrhythm, shared logical clocks, source-to-output highlighting, isolated editable sessions and accessible embeddings.

## 5. Simon Says, libraries and interactive programming
The robot icon supplied by Matthew (canonical user Library image: libfile_e2b8640ad5748191980cdc2784a0a93d; verify final asset path) became Simon's face. Ordinary REPL messages say **Simon Says:**, with deterministic language explanations as the baseline and optional AI assistance proposed through an MCP integration. AI assistance must be recognizably separate from deterministic diagnostics and never grant host permissions or silently overwrite code.

The library design differentiates a small kernel, rich optional vocabulary and self-describing semantic interfaces. Every library should explain its types, meaning, constraints, capabilities, costs where known and failure guidance. Discovery should distinguish availability from permission. Native modules give users libraries authored in Simon itself. The REPL uses transactions, explicit revisions, bounded history, presentation contracts and an isolated browser worker, so a failed edit cannot destroy earlier working code or replay sound accidentally.

The emerging philosophy is human-writable and AI-first every time. A language that explains itself is useful even when no LLM is connected.

## 6. The mistakes are part of the story
Selected examples from Lucy's independent reviews, not exhaustive issue history:

- Module depth checking: memoization initially let import order change whether a too-deep dependency graph was accepted.
- Committed REPL revisions: an altered dependency could silently change computation while the revision token stayed the same. Immutable dependency snapshots and explicit refresh addressed the observed defect.
- Resource amplification: a little dependency graph generated thousands of repeated capability provenance entries.
- Pattern matching: a wide record could be accepted as exhaustively matched when the missing branch still failed at runtime. Another defect made a wildcard over boolean fields explore exponentially many assignments. A repaired implementation independently passed 149/149 tests; a 23-boolean-field wildcard probe went from 3,357 ms before repair to 0.83 ms after, individual observations not formal benchmark averages. This was a particularly good lesson: clever computation is not unnecessary computation.
- Language ergonomics: published LANGUAGE-002 failed two tests in Lucy's isolated clean archive, despite the dirty local working copy passing 156. Option/Outcome type family recognition and transitive default capability-construction restrictions were the next repair gate. Do not portray these as already fixed at this checkpoint.

The review process deliberately distinguishes production results from prototype tests, excluded fixtures and reported tests. Logic R5 still has 10/36 direct production passes with 26 scope exclusions; reference model passes are not production results. AI-first tooling exists; comparative model benefit is not established until controlled live trials. Browser-scheduled audio is not human audition. No release-readiness claim.

Useful evidence:
- https://github.com/matthewjameswatkins1978-cyber/simon/blob/63ed85d9411a67279ac432baa3fd298feca9464b/docs/SIMON-LANGUAGE-001A-ACCEPTANCE.md
- https://github.com/matthewjameswatkins1978-cyber/simon/blob/e5ef29cb00c392cab270223834ad1e365e7c957b/docs/SIMON-LANGUAGE-002-RECEIPT.md
- https://github.com/matthewjameswatkins1978-cyber/simon/blob/570db330c8e247f634b85dd4426357797bf7b52f/docs/SIMON-CONSOLIDATION-AND-COMPUTE.md

## 7. A pause, criticism and a change of emphasis — 18 December 2026
During a compute allowance break, Matthew asked Antigravity to critique the language. Its candid review pointed to real AI-first mechanisms but missing model evidence; repeated fail-open boundary bugs; duplicated projection maintenance; bundle growth; weak direct R5 conformance; ad hoc type identity and some authoring friction. Lucy agreed on the central weaknesses, with corrections to claims about totality, existing lists, D1 checkpoints and dirty-tree test evidence.

Rather than immediately adding more syntax, we researched a coherent semantic spine and automatic computational machinery. The design combines build-time projections, inferred capability summaries, canonical type identity, deterministic shared budget primitives, contract testing, content-addressed functions, bounded incremental recomputation and sequential-equivalent automatic parallelism. Research influences include MLIR/Roslyn, Koka, Wasmtime, Unison, Salsa, Futhark, Lustre, OCaml, Hypothesis and EvalPlus. Each choice is proposed and requires an experiment; no implication it is already implemented. Matthew wants concurrency and parallelism largely invisible to the programmer, with host GC and carefully bounded memory, not a custom collector. The Conductor is a provisional host-side scheduling design, not a released feature.

Matthew corrected Lucy's description of Simon as a "modest" language. That was exactly right: size is one of the constraints, not the ambition.

> Simon is a small, AI-first programming language that punches well above its weight, with a sophisticated understanding of its own computation.

Founding wording recorded on GitHub at https://github.com/matthewjameswatkins1978-cyber/simon/blob/ee56bfe29bc2fe3fbb137c6ea62170cbf0040e80/docs/SIMON-0.1-ROADMAP.md.

## 8. Possible Toolglass series — editorial proposals, not commissioned or scheduled
Working series title: **Making Simon — The Small Language with Big Ideas**
Alternate titles: *Simon Says: Building a Language for Humans and Machines*; *From Type-In to Takeover* (the latter is playful, not a literal historical claim).

1. **A program in a magazine.** The 1980s type-in tradition, Toolglass, the original idea, first little running program. Reader edits a tiny sketch.
2. **Teaching a computer to explain itself.** AI-first beyond a chatbot; check/inspect/typed holes, structured diagnostics and revision-bound repair. Reader fixes an intentionally incomplete program.
3. **When a rhythm becomes a picture.** One pattern, multiple media; exact time, Euclidean rhythms, musical theory, graphical transformation. Reader varies a motif and hears/sees the result.
4. **The bugs that made the language better.** Candid examples of limits, module identity, exponential analysis, what independent review did and did not establish. Use safe bounded demonstrations; no exploit how-to for deployed services.
5. **The library that explains itself.** Modules, semantic contracts, discoverable creative vocabulary; small kernel and optional batteries. Reader composes an existing library.
6. **The clever stuff behind the curtain.** Research and experiments in content identity, incremental computation, automatic concurrency, resource discipline and scheduling. Publish observed results, explicitly label hypotheses and failures.
7. **Simon Says.** The interactive REPL and eventual optional AI assistant; why deterministic and model responses are separate; compare actual AI generation and repair evidence when available.
8. **The computer that never existed.** Glass ’78, a modern creative fantasy computer and reader cartridges. A playful culmination, only when working examples are ready.

Each instalment should show a small running artifact and link exact source/revisions when possible. Mix narrative, examples, screenshots and compact box-outs; reader experiments matter more than promotional claims. Toolglass should apply the same critical standards to our own software as to anyone else's. Do not publish until co-editors approve. Possible recurring journal sidebar: what we tried / what went wrong / what actually worked / what comes next.

## 9. Questions worth asking Matthew
These are open oral-history questions, not invented answers.
- Why the name Simon? Did Simon Says come first or emerge from the REPL conversation?
- Was the magazine origin sparked by a specific Turtle/music interaction, the AI-first language article research, a memory of type-in listings, or a combination? What do you recall as the immediate trigger?
- Which particular computers, magazines, languages or type-in programs mattered to you personally? Which qualities should Glass ’78 capture, and which should it leave behind?
- What felt missing in existing creative languages and JavaScript when you first imagined Simon? How would you describe the one thing that would make a reader say "I want to use that"?
- Any particularly important early illustration/example, surprise, turning point, or argument with Lucy/Gemini/Antigravity worth preserving? Attribution and personal recollections welcome, uncertainty explicitly noted.

## 10. Journal maintenance
At significant milestones append a dated event with author, motivation, choice, rejected alternatives, observed problem, repair, evidence link SHA, what remains unknown, and possible exhibit idea. Distinguish Matthew's recollection, Lucy's synthesis, agent reports and independently reproduced evidence. Keep chronological receipts authoritative for technical results; use this as editorial memory. Include no private machine paths, credentials, model API keys or personal data in public editorial records. Preserve the story during pauses. This document is public GitHub design-branch history, not a Toolglass publication or an announcement.
