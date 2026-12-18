# SIMON-LOGIC-006 — Variant types, module interfaces and typed-hole conformance

Isolated research lane under `research/logic/round6/`; previous rounds preserved, no production
edits, other worktree writes, merges, paid calls, downloads or new dependencies.

## Pinned baseline and scope

- Latest observed production receipt pinned as baseline:
  `641045cc3490e73ce25e8943ee4b017360be93cf` (`repl/creative-console`), loaded only via
  `git archive` + existing local esbuild into OS temp.
- Roadmap read from
  `ace6696646a4d78a4f3d37df81d49a4af6ace2ef:docs/SIMON-0.1-ROADMAP.md` (LIBRARY-002 native
  modules/imports; LANGUAGE-001 closed variants/exhaustive match/optional/outcome/typed-hole
  design).
- Baseline `641045c` does **not** implement variant declarations, `match`, native
  `module`/`import`/`export`, or `Option<T>`/`Outcome<T>`; those probes are recorded as
  `NOT_IMPLEMENTED_AT_PINNED_BASELINE`. All new-feature fixture results are explicitly
  **prototype/oracle only**, never claimed as production SUT passes.
- Existing baseline typed holes (function return and record fields), `patchNode`, and canonical
  `format` were probed and pass (8/8 baseline checks).

## Reproduce

```powershell
cd F:\Projects\simon-research-logic
node research/logic/round6/run.mjs
node research/logic/round6/run.mjs --strict
```

Expected/observed: **72/72 fixtures pass, 400/400 independent property-oracle cases pass,
18/18 formatter roundtrip/idempotence checks pass, 8/8 pinned baseline probes pass, 0 harness
errors, strict exit 0** (runtime 343.9 ms single Node v24.19.0 run including temp baseline load
and tokenizer measurement; indicative only).

## Prototype deliverables

- `lib/syntax.mjs` — lexer/parser/formatter/GBNF/describe prototype for `module`, explicit
  `export`/`import` with offline hash pin, closed variants, `match` patterns, `?hole`, built-in
  `Option<T>`/`Outcome<T>`.
- `lib/checker.mjs` — offline module linker (explicit exports/private-by-default, qualified
  import access, content digests, hash pins, cycle rejection, bounded link totals/depth,
  transitive capability/effect accounting, privacy/interface checks), type checker, closed
  variant/match exhaustiveness + usefulness/witness algorithm, typed-hole collection with
  expected types and spans.
- `lib/eval.mjs` — fuel/allocation-metered evaluator for prototype subset + span-bound
  `patchHole`.
- `lib/fixtures.mjs` — 72 fixtures across 6 feature families.
- `run.mjs` — fixture runner, independent finite-shape property oracle, formatter/GBNF/describe
  metrics, pinned baseline probes, results writer.
- `fixtures/variant-module-fixtures.json` — portable source-level fixtures for Antigravity.
- `results.json` — latest full measured evidence.
- `EXPERIMENTS.md`, `FINDINGS.md`, `RECOMMENDATIONS.md`, `SOURCES.md`, `RECEIPT.md`.

## Feature coverage

- **variant constructors/declarations (13 fixtures)**: closed constructors with payload/nullary,
  aliases, imported variant identity, expected-type disambiguation, ambiguous constructor,
  missing/extra/wrong field, recursive variant rejection, duplicate constructor/field, unknown
  type/constructor.
- **exhaustive match/patterns (16)**: complete arms, wildcard, nested patterns, missing nested
  constructors with witness, duplicate/unreachable cases, empty match, unknown pattern tag/field,
  duplicate pattern field/binding, non-variant scrutinee, branch mismatch, rename binding,
  nullary patterns.
- **Option/Outcome (7)**: built-in generic-like `Option<T>`/`Outcome<T>`, nested Option
  exhaustiveness, missing type context, missing Err, user generics rejected.
- **typed holes (10)**: match-arm expected type from annotation/other arms, constructor field,
  list/record fields, imported function argument type, Option constructor field, spans + patch
  (single module and cross-module), unknown scrutinee limitation, hole in pattern malformed.
- **module interfaces/linking (23)**: valid offline link + digest + private helper hidden,
  private/not-imported/missing module, cycle/self-cycle, hash pin match/mismatch, header
  mismatch, remote URL/path imports forbidden, private type in exported fn/type, duplicate
  imports/functions, kind mismatch, transitive capabilities granted/not granted, unknown
  capability, link module/byte/depth limits, recursion forbidden.
- **resource/cost/formatting (3 fixtures + 18 format checks + 400 property cases)**: fuel cap,
  allocation cap, measured metrics (21 fuel, 2 allocations, depth 2 for representative
  variant+match test), canonical formatter roundtrip/idempotence, GBNF prototype, projected
  describe docs 168 o200k / 164 cl100k tokens.
