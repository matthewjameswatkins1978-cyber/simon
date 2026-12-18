# Simon 0.1 — completion roadmap and design decisions

**Date:** 18 December 2026 · **Owner:** Matthew Watkins · **Coordinator/reviewer:** Lucy · **Implementation:** Antigravity
**Status:** agreed provisional design direction from Matthew/Lucy/Gemini consultation; implementation and release remain subject to evidence. Not a claim that these features exist.
**Evidence anchor:** REPL-002B receipt commit `83aadb4791cd5fb8c1b20a642fbef3c313b60226`, independently rerun 110/110 production tests. Runtime reported 21,731 bytes gzip, zero runtime dependencies. REPL-002C final qualification pending at last independently reviewed state. The R5 adapter's reported 30/36 is not accepted as production-session proof because it simulated important session behaviours; require direct production calls and explicit exclusions. No human audio audition or live comparative model qualification claimed.

## Product and design invariant

**Founding philosophy — Matthew Watkins, 18 December 2026**

> Simon is a small, AI-first programming language that punches well above its weight, with a sophisticated understanding of its own computation.

Small by design. Powerful through composition. Intelligent through its architecture. The programmer supplies the imagination; Simon takes care of the machinery.

Small, AI-first, human-writable, embeddable, deterministic and resource-bounded creative language (MIT). Computational kernel + rich optional vocabulary + self-describing semantic tools. Explicit host capability grants; pure plans never run effects. Toolglass interactive articles and Glass '78 fantasy computer are real-use validation targets, not reasons to add general-purpose OS access or build a DAW. Preserve independent research and existing source compatibility where practical; measure every material delta. No feature enters core solely for novelty or stylistic preference.

## Decisions
- Essential: native modules with explicit import/export/private-by-default, host-resolved offline dependency DAG, content hashes, cycle rejection, bounded linking and transitive resource and capability accounting. No runtime URL imports, registry or version solver in 0.1.
- Essential: closed discriminated variants + exhaustive match, safe optional/outcome values based on the same mechanism where feasible. Design variant constructors, match patterns, destructuring, typed-hole expected types, source spans, formatter, grammar export, IR and semantic introspection together BEFORE syntax is frozen. Test missing/duplicate cases, malformed constructors, nested patterns, hole type propagation, resource cost and module-boundary visibility. Keep the initial pattern subset small; no general recursion or unrestricted guards. Do not require user generics to ship; explore only if option/result usage demonstrably needs them.
- Authoring wins: record destructuring; named/default arguments (evaluate supplied arguments once in a specified order, defaults deterministic, precise duplicate/missing/unknown argument diagnostics). Existing local inference and record shorthand should be reused. Evaluate list destructuring separately. No speculative new grammar without measured value.
- Formalise existing finite num, safe integer bounds, canonical exact rational values and conversion/overflow rules. No second rational system or implicit float-to-rational conversion; exact arithmetic already available through explicit helpers. Review equality, evaluation order, canonical serialization, Unicode, resource checks and cross-host determinism; distinguish exact from tolerance-based numeric results. Units are either genuinely checked domain values or documented conventions, not pretend nominal aliases.
- Optional library: keyed pure randomness (seed + key, stable derivation; define encoding and algorithm), reusable graphics/music/math transforms, fields and damped inverse fitting when qualified. No uncontrolled scope growth. Research prototypes are not production evidence; human audition required for subjective music claims.
- Native test/expect and verified examples, deterministic fixture runner; test definitions are tooling, not runtime effects. Contract guarantees distinguish type validity, fixture checks, verified invariants, and unknown. Static costs only when defensible; otherwise explicit unknown or conservative limits, never guessed costs.
- Optional semantic tools: revision-bound structural editing, verified examples, bounded type-directed composition discovery, plan/output behavioural comparison, concrete counterexample probing and bounded typed-hole candidates. Reuse existing inspect/patchNode/IR/describe/semantic contract infrastructure. Search and probing are pure, bounded and never grant capabilities; report actual tested equivalence, not general proof or mathematical minimality. No unrestricted synthesis or theorem prover.
- Common portable cartridge JSON format for Toolglass/Glass '78: source, module hashes and versions, initial state, seed, bounded assets, presentation metadata, author/licence, requested capabilities and resource requirements. Host validates before load; declarations never grant permission; reject authority smuggling and missing/hash-mismatched dependencies. Define version/compatibility and import/export integrity.
- Host adapters: input, timers, accessibility, controls, storage and structured data only through explicit capabilities/events, deterministic input logs where applicable. No ambient IO/clock/randomness, dynamic eval, mutable escaping closures, unbounded loops, general concurrency or DOM/network access in kernel.
- Release foundations: stable versioned diagnostic IDs/protocol, module/capability versioning, reproducible build/package/CLI, compatibility and migration policy, headless tests and accessible embedding. Autocomplete, trace/profiling and LSP adapter reuse semantic information; heavy LSP, full package registry, and extensive generics/recursion deferred.

## Ordered delivery
1. REPL-002C — direct production acceptance, monotonic client sequence, long-session and recovery qualification.
2. LIBRARY-002 — native modules/imports. Account for upcoming variant and pattern syntax in module interface/IR contracts; do not implement unrelated syntax in this commission.
3. LANGUAGE-001 — coordinated variant/exhaustive match, optional/outcome semantics, typed-hole/pattern design; qualified syntax.
4. LANGUAGE-002 — destructuring and named/default args; review common authoring friction.
5. TEST-001 — native tests/assertions, executable examples, semantic conformance and honest cost envelopes.
6. LIBRARY-003 — permission-aware compositional discovery and compact contextual assistance.
7. SEMANTIC-001 — structural revision edits, plan comparison, bounded counterexamples.
8. SEMANTIC-002 — typed-hole candidate ranking and guided repair.
9. CREATIVE-001 — integrate qualified Pi graphics/music/maths research, optional packs, actual authored examples.
10. CARTRIDGE-001 — portable bundle schema and trust boundary.
11. EMBED-001 — Toolglass isolated accessible exhibits, no production deploy before acceptance.
12. AI-QUALIFICATION — fresh held-out tasks across math/data/music/graphics/state/modules/edit/repair; compare fair JS/Python and Simon baselines, small and large models, fixed repair budgets, correctness, token counts, latency, discovery accuracy, permissions, uncertainty and failure rates. Do not claim AI superiority without measurements; no paid calls without authority.
13. SIMON-0.1 — independent release acceptance, compatibility/reproducible package, end-to-end exhibit, final documentation and measured runtime footprint. Glass '78 can branch once needed graphics/input/music/cartridge capabilities are ready; not blocked on every optional AI tool.

## Handoff and evidence
Existing research branches (latest reviewed): logic `1fe4baa8361f90692bad7e0241451dce5c524897` (36 reference fixtures + 6 baseline checks, not production passes); mathematics `546abe481a352fefa289dc8d10fbd38f71c9ac94` (12 tests); graphics `1de954e43a716f88b359debbeae8b983f6f23387` (28 tests); music `5b5ab30ec12203a0b3ca2eb1bf30efd4d47bbced` (15 tests). Principal suites independently rerun, 97 checks. Preserve these lanes; adapt qualified ideas into implementation, not wholesale merge. Gemini's proposed byte sizes/token savings are hypotheses, not results.

Read existing SEMANTICS, LANGUAGE_GUIDE, SIMON-LIBRARY-ARCHITECTURE, SIMON-REPL-ARCHITECTURE and current receipts. Before each commission establish current accepted baseline, smallest decisive positive/negative tests and applicable independent fixtures. Keep production main and implementation branches under existing acceptance gates. No additional architecture churn unless concrete usage exposes a material missing capability. This roadmap is a design note, not a release or merge authorization.
