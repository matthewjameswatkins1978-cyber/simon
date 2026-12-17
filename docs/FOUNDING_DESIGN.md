# Simon Founding Design (Updated SIMON-002)

## 1. Purpose & Identity

Simon is **an ultra-modern Lisp in philosophy, designed for artificial intelligence, with multimedia batteries included** — combining Lisp's intellectual economy, Processing's creative vocabulary, Lua's embeddability, and modern AI-oriented semantic tooling.

It targets interactive graphics, music, sound, animation, and educational simulations (initially *Simon Says: Adventures in AI-first computing* in Toolglass, without coupling Simon's core to Toolglass).

See [MULTIMEDIA_ARCHITECTURE.md](MULTIMEDIA_ARCHITECTURE.md) for the three-layer architecture (Simon Core, Simon Standard Library, Simon Multimedia).

## 2. Core Architectural Laws

1. **AI-first at the edges; deterministic at the spine**: Models generate and repair Simon source; the parser, type checker, evaluator, and host validator are 100% deterministic with zero runtime AI dependency.
2. **Actions as immutable values**: Capability expressions (`turtle.forward(40)`) construct frozen action values rather than performing side effects. Planning is pure.
3. **Authority belongs to the host**: The host owns persistent state, capability manifests, grants, and execution. The host treats every plan—even one from Simon's own interpreter—as untrusted until re-validated against current contracts and grants.
4. **No ambient authority**: Simon has no filesystem, network, clock, random, DOM, or global JS object access.
5. **Bounded by construction**: No general mutation, no unbounded loops, no recursion, no closures, and explicit resource limits (fuel, allocations, call depth, list/string/record/state/action sizes).

## 3. Embedding Architecture

```text
  AI / Author ──▶ source (.simon)
                      │
                      ▼
  Core: describe(ctx) / check(src, ctx) / inspect(checked, query) / patchNode(...)
                      │
                      ▼ (only if status === "valid")
  Core: plan(checked, event, state, limits) ──▶ { state, actions[], metrics }
                      │
                      ▼ (untrusted proposed plan)
  Host: run(plan, manifest, grants, executors, options) ──▶ RunOutcome
```

## 4. Semantic Compression Hypotheses

- **Explicit `fn` signatures + inferred `let` bindings**: Reduces ambiguity at function boundaries while avoiding repetitive local type annotations.
- **Named pure functions + `map_ctx`/`filter_ctx` instead of closures**: Eliminates closure-capture reasoning and simplifies static call-graph cycle detection.
- **One effect mechanism**: Eliminating a separate `emit` statement in favor of action values reduces syntactic surface area.
- **Self-describing kernel**: `describe(context)` derives built-ins and active capabilities directly from runtime metadata, keeping the pocket reference under 1,000 BPE tokens.
