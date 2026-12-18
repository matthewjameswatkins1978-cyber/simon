# SIMON-LOGIC-006 — Recommendations and handoff

## For Antigravity (LIBRARY-002 / LANGUAGE-001 implementation)

1. **Use prototype fixtures as acceptance sketch, not frozen syntax.**
   `research/logic/round6/fixtures/variant-module-fixtures.json` + `run.mjs` cover 72 fixtures +
   400 property cases. Adapt names/diagnostic codes deliberately with Lucy; do not claim SUT
   passes until production tested (pinned 641045c has none of these features).

2. **Variants/match recommended minimal design:**
   - closed nonrecursive variant declarations `type Name = Tag { field: T, ... } | Other`;
     reject recursive variants `RECURSIVE_TYPE`; constructor tags resolve by expected type,
     fallback unique global tag, else `AMBIGUOUS_CONSTRUCTOR` with suggestions.
   - typed holes propagate expected type through constructors, match arms, lists, records,
     function args (including imported signatures) and retain exact source spans; reuse
     existing `patchNode`/revision hygiene instead of inventing a second patcher.
   - exhaustive `match` with constructor/destructuring/wildcard patterns only initially; no
     literal patterns, guards or or-patterns. Use matrix usefulness algorithm + missing-witness
     diagnostics (`NON_EXHAUSTIVE_MATCH`, `DUPLICATE_MATCH_CASE`, `UNREACHABLE_MATCH_CASE`,
     `UNKNOWN_CONSTRUCTOR`, `UNKNOWN_FIELD`, `DUPLICATE_PATTERN_FIELD/BINDING`,
     `MATCH_NOT_VARIANT`).
   - built-in `Option<T>` (`Some/None`) and `Outcome<T>` (`Ok/Err`) reuse same mechanism; keep
     user generics out until concrete demand; return `MISSING_TYPE_CONTEXT` for unannotated
     generic constructors and `USER_GENERICS_UNSUPPORTED` for user generics.

3. **Native module interface recommendations:**
   - module header + explicit `export` on type/fn; private-by-default; explicit import list per
     alias with qualified access; no implicit re-exports.
   - host-resolved offline module table only; reject URL/path imports `REMOTE_IMPORT_FORBIDDEN`;
     cycle/self-cycle `MODULE_CYCLE`; missing module `MODULE_NOT_FOUND`; private/non-imported
     symbols `PRIVATE_SYMBOL`/`SYMBOL_NOT_IMPORTED`; exported signatures/types cannot expose
     private local types `PRIVATE_TYPE_IN_SIGNATURE`.
   - content digests per module (`sha256` of canonical module source — decide canonical
     format-vs-exact source policy before hash pins) and optional import hash pin check
     `MODULE_HASH_MISMATCH`; bounded modules/source bytes/AST nodes/import depth
     `MODULE_LIMIT_EXCEEDED`.
   - transitive capability/effect accounting across imports with `granted` derived from host
     grants; declarations never grant; integrate with existing library contracts/discovery
     rather than duplicating metadata.

4. **Update lexer/parser/checker/formatter/GBNF/inspect/describe together:** stable diagnostic
   codes, source spans on constructor/pattern/match/hole nodes, formatter roundtrip/idempotence,
   `describe()` under 1,500-token reference budget. Prototype feature describe add is ~168 o200k
   tokens; baseline reference context 1,216; validate with gpt-tokenizer in tests.

5. **Resource/cost:** charge fuel/allocation for variant construction and match evaluation, keep
   caps mandatory, and add property/differential checks for exhaustiveness and hole propagation
   (400-case generator pattern available in `run.mjs`).

## For Lucy

- Pinned baseline `641045c` independently probed 8/8 existing checks (typed holes/patch/format),
  new features absent/`NOT_IMPLEMENTED`; no SUT pass claim.
- Prototype/oracle: 72/72 fixtures, 400/400 property oracle, 18/18 formatter roundtrip,
  representative resource metrics (21 fuel/2 alloc), transitive capability/link limit evidence.
- Previous rounds preserved; no production/other worktree edits.

## Open questions / limitations

- Canonical module hash policy: exact source vs formatter-canonical source (formatting changes
  exact digest and invalidates pins in prototype fixture).
- Whether constructors should be globally unique or type-qualified; prototype supports
  expected-type + unique/ambiguous diagnostics, no explicit `Type.Tag` expression qualification
  beyond parser support for `Type.Tag { ... }` patterns/constructors where typed.
- Match scrutinee hole expected type remains unknown; consider bidirectional inference from
  pattern constructors later.
- Module evaluation/linking is in-memory research only; production must integrate with
  existing `src/library`, `src/core` spans, REPL/session revisions; no host effect execution in
  prototype.
- No live model/human usability trials; no GBNF engine validation.
