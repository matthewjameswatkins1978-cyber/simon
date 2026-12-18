# SIMON-LIBRARY-002 — Native Simon Modules

Authority: Matthew Watkins
Commissioner: Lucy
Implementation: Antigravity
Workspace: F:\Projects\simon
Repository: matthewjameswatkins1978-cyber/simon
Licence: MIT
Candidate base: 641045cc3490e73ce25e8943ee4b017360be93cf (REPL-002C receipt)
Branch: library/native-modules (create from verified candidate, not main)
Roadmap: https://github.com/matthewjameswatkins1978-cyber/simon/blob/ace6696646a4d78a4f3d37df81d49a4af6ace2ef/docs/SIMON-0.1-ROADMAP.md

## Objective
Make Simon capable of authoring, importing, composing, inspecting and testing reusable native Simon libraries without duplicating definitions or requiring JavaScript. Preserve the small, deterministic kernel and explicit host capability boundary.

## Preflight
Lucy verified candidate remote SHA and independently reran 112/112 tests. Full REPL-002C acceptance is still open: 10/36 direct Logic R5 fixture passes and 26 reported exclusions, with direct equivalent production regressions; do not relabel this 36/36 production conformance. Keep this delta isolated and reversible; no merge/release pending independent acceptance. Read roadmap, existing library/repl architecture, SEMANTICS, LANGUAGE_GUIDE and 002C receipt. Fetch design branch read-only. Treat all design examples as proposals, not implemented syntax.

## Scope
1. Minimal native module declarations, explicit imports and exports, private-by-default definitions. Choose one clear surface syntax after small parser/checker spike; support qualified resolution/aliases and explicit name collision diagnostics. Preserve existing single-file source and host library namespaces.
2. Host-supplied, offline module resolver/catalogue with canonical module identity, source/content digest, versioned public interface and explicit dependency list. Reject missing, ambiguous, hash-mismatched or cyclic dependencies before evaluation. No filesystem/network loading by guest code, dynamic imports or remote registry.
3. Link through existing AST/check/plan machinery, not textual concatenation or a second interpreter. Keep lexical ownership, private symbols and source spans per module; resolve cross-module function/type references, preserve canonical format/IR/inspect/patchNode and revision identity. No ambient initialization effects; deterministic evaluation. Account for later closed variants/match, destructuring and typed holes at the interface level without implementing them in this commission.
4. Project native exports into existing semantic-library contracts and compact discovery directly from authoritative checked declarations. Native examples may use existing check/plan fixtures; no new testing language yet. Distinguish available/loaded/permitted/restricted and pure vs capability use. Module declarations and dependencies never grant authority; plan/run still enforce host grants; any direct/transitive capability requirements and resource bounds must be explicit and honest.
5. Bound aggregate dependency count/depth, source bytes, AST/compile/evaluation fuel, allocations and generated output across the graph; avoid duplicated evaluation or exponential expansion through diamond imports. Hash canonical bytes/source identity precisely; distinguish source and interface digest if needed. Deterministic resolution, no implicit version selection or dependency solver.
6. Integrate native modules with CLI and REPL session/export using the same resolver and revision-aware state. Failed or stale module edits preserve committed source, graph and authority; no effect replay. Existing source exports remain valid; document the module bundle boundary for future cartridge format without designing it now.
7. Deliver native Simon examples: shared geometry helper, rhythm/pattern helper, one cross-media consumer, and one private helper. All must actually run through the real Simon checker/evaluator, not a host implementation disguised as source.

## Research coordination
Logic Pi: SIMON-LOGIC-006 independent module/variant fixtures (research/logic/round6); use published applicable fixtures when available. Graphics: SIMON-GRAPHICS-006 portable cartridge/embed research. Music: SIMON-MUSIC-005 native creative vocabulary. Mathematics: SIMON-MATH-006 inverse design and numeric contracts. No overlap with production; read-only their worktrees. Do not block routine implementation waiting for research. Register adopted/deferred findings and limitations.

## Acceptance
- Existing 112 tests and applicable independent Logic R3 probes pass; report R5 direct results/exclusions honestly.
- New direct negative/positive tests for imports/exports/private, name collisions, unresolved imports, duplicate ids/digests, cyclic and diamond graph, invalid source/type errors with correct module spans, hidden/denied capabilities, aggregate budgets, no side effects during load/check, canonical deterministic format/check/plan, stale revisions and failed module edits, CLI/REPL equivalence.
- Demonstrate that a native library can be authored in Simon, discovered by signature, imported offline, and executed via same runtime; two consumers can load it reproducibly.
- Compare core/runtime-host/module tooling bundle sizes, parse/link/evaluation latency, compact library discovery tokens and direct runtime dependency count. Keep core growth justified, module tooling optional where feasible. No paid model calls. No broad rewrites.
- Preserve main and all research worktrees. No release or merge before Lucy's independent acceptance.

## Deliverables
Commit implementation in logical stages; update language and library guides; create docs/SIMON-LIBRARY-002-RECEIPT.md including exact SHA, observed tests, exclusions, benchmark delta, design decisions, limitations, module syntax examples and next action. Push library/native-modules and verify remote SHA. Escalate only consequential syntax/authority conflicts or blocked proof, not routine reversible choices. Stop before LANGUAGE-001 implementation.
